// The switch of the crew's way of working, asked for on the settings page: `terminals` or `own`, each way doing the one
// away from itself. Nobody at work is cut off but a Group Leader, whose turn the page says is cut.
//
//   look     who holds it, what ends and what stays, read at the press again with everything still
//   write    `sessions` in settings.json, in one step: before it the crew works as it did, after it the other way
//   end      Crew's background part ends as at any stop, and Pomade starts it again
//
// The new way's start does the rest: it puts away the conversations of the old one's Group Leaders and records the way it
// is on last (`runsOf`), so a stop at any point is gone on from. The setting changed by hand comes to the same.

import { type ApiHandler, type HostClient, HostError } from "pomade-kit/sdk";

import type { Sessions } from "../../engine/api.ts";
import { SWITCH_METHODS, type SwitchAnswer, type SwitchHolder, type SwitchLook, type SwitchMate } from "../../engine/switchApi.ts";
import type { GroupList } from "../../groups/api.ts";
import { groupList } from "../../groups/tree.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { readAppSettings, writeSessions } from "../engine/sessions.ts";
import { asJson, invalid, paramsOf } from "../params.ts";
import { NO_GROUP, openWork, together } from "./openWork.ts";

/** What one way knows of its crew at one moment. A holder's group is named here. */
export type CrewNow = { holders: Omit<SwitchHolder, "group">[]; mates: Omit<SwitchMate, "name">[]; problem?: string | undefined };

export type CrewSwitchOptions = {
  workspace: string;
  /** The way this one is. */
  sessions: Sessions;
  host: () => { project: Pick<HostClient["project"], "list"> } | undefined;
  /** Holds still what could start, until `letGo`; a sentence for the Owner when it cannot. */
  still: () => Promise<{ letGo: () => void } | string>;
  /** Asks Pomade what it has to; the read of the crew itself then waits for nothing. */
  now: () => Promise<(groups: GroupList) => CrewNow>;
  /** Ends Crew's background part. */
  end: () => void;
  say: (words: string) => void;
};

export type CrewSwitch = {
  handlers: Record<string, ApiHandler>;
  /** `handlers` that answer nothing any more once the switch was made. */
  untilThen: (handlers: Record<string, ApiHandler>) => Record<string, ApiHandler>;
};

const AWAY = "Crew is not connected to Pomade. Try again in a moment.";
const UNREADABLE = (problem: string): string => `Apps/pomade-crew/settings.json was left as it is: ${problem}. Mend the file, then switch.`;

export function crewSwitch({ workspace, sessions, host, still, now, end, say }: CrewSwitchOptions): CrewSwitch {
  const other: Sessions = sessions === "own" ? "terminals" : "own";
  let isMade = false;

  /** Reads the projects first, then everything else at one moment. */
  const lookNow = async (): Promise<SwitchLook> => {
    const listed = await host()?.project.list();
    const crew = await now();
    if (!listed) return { sessions, holders: [], mates: [], stays: [], waits: { tasks: 0, cards: 0 }, problem: AWAY };
    const groups = groupList(listed);
    const { holders, mates, problem } = crew(groups);
    const nameOf = (groupId: string | null): string => groups.groups.find(({ id }) => id === groupId)?.name ?? NO_GROUP;
    const order = groups.groups.map(({ id }) => id);
    const setting = readAppSettings(workspace);
    const inTheWay = problem ?? ("problem" in setting ? UNREADABLE(setting.problem) : undefined);
    return {
      sessions,
      holders: holders.map((each) => ({ ...each, group: nameOf(each.groupId) })),
      // One whose group is gone has nobody to end it for.
      mates: mates.flatMap((each) => (order.includes(each.groupId) ? [{ ...each, name: nameOf(each.groupId) }] : [])).sort((a, b) => order.indexOf(a.groupId) - order.indexOf(b.groupId)),
      stays: openWork(workspace, sessions, listed),
      waits: together(openWork(workspace, other, listed)),
      ...(inTheWay === undefined ? {} : { problem: inTheWay }),
    };
  };

  const go = async (): Promise<SwitchAnswer> => {
    const held = await still();
    if (typeof held === "string") return { status: "refused", look: { ...(await lookNow()), problem: held } };
    let look: SwitchLook;
    try {
      look = await lookNow();
      const refused = isMade || look.holders.length > 0 || look.problem !== undefined;
      // No wait from the look to here.
      const problem = refused ? undefined : writeSessions(workspace, other);
      if (problem) look = { ...look, problem: UNREADABLE(problem.problem) };
      if (!refused && !problem) isMade = true;
      else {
        held.letGo();
        return { status: "refused", look };
      }
    } catch (error) {
      held.letGo();
      throw error;
    }
    say(`the crew is switched from ${sessions} to ${other}: Crew ends and starts again`);
    end();
    return { status: "switching" };
  };

  return {
    handlers: closedToOthers(
      {
        [SWITCH_METHODS.look]: async () => asJson(await lookNow()),
        [SWITCH_METHODS.go]: async (raw) => {
          const { to } = paramsOf(raw);
          if (to !== "own" && to !== "terminals") return invalid("to is own or terminals.");
          // A page that shows the way there was before the last switch.
          if (to === sessions) return asJson({ status: "refused", look: await lookNow() } satisfies SwitchAnswer);
          return asJson(await go());
        },
      },
      [],
    ),
    untilThen: (handlers) =>
      Object.fromEntries(
        Object.entries(handlers).map(([method, handler]): [string, ApiHandler] => [
          method,
          (params, context) => {
            if (isMade) throw new HostError("app-error", "Crew is starting again. Try again in a moment.");
            return handler(params, context);
          },
        ]),
      ),
  };
}
