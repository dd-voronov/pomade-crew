// Who makes a call on tasks: a crewmate, a group's leader, or anyone else in a terminal of Pomade's, which is the
// Owner and the agents they work with. Told by the session in the caller's tab as Pomade has it, never by what the call
// says. A crewmate works on its one task, so it changes no task here; a Group Leader has its own group's tasks and no
// other; the rest are held to no group.

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import type { Group } from "../groups/api.ts";
import type { TaskRow } from "../tasks/api.ts";
import type { SettleParams } from "../tasks/groupLeaderCall.ts";
import type { TaskAgent } from "../tasks/record.ts";
import { projectOf } from "./caller.ts";
import type { OwnersWords } from "./directionSources.ts";
import type { OwnTask } from "./ownTasks.ts";
import type { TaskIndex } from "./taskIndex.ts";

export type Who = { is: "crewmate" } | { is: "mate"; groupId: string } | { is: "other" };

/** A call that may be made: from which project, by whom, and its fields without those that only say so. */
export type Admitted = { ok: true; projectId: string; agent: TaskAgent; params: Record<string, unknown> } | Refusal;
type Refusal = { ok: false; refusal: string };

export type WhoCalls = {
  of(caller: Caller, tabs: readonly AgentTabInfo[]): Who;
  /** A call that makes a task, or changes those it names. `makes`: it says with `project` where the work is. */
  admit(caller: Caller, tabs: readonly AgentTabInfo[], params: Record<string, unknown>, makes: boolean): Promise<Admitted>;
  /** Why the caller may not steer the crewmate of a task; undefined when it may. */
  steerRefusal(who: Who, row: TaskRow | undefined): string | undefined;
};

export type WhoCallsOptions = {
  ownTask: (caller: Caller, tabs: readonly AgentTabInfo[]) => OwnTask | { broken: string } | undefined;
  /** The group whose Group Leader is in the caller's tab. */
  mateOf: (caller: Caller, tabs: readonly AgentTabInfo[]) => string | undefined;
  index: Pick<TaskIndex, "named">;
  groupOfTask: (row: TaskRow) => string | null;
  group: (groupId: string) => Promise<Group | undefined>;
  /** Finds the Owner's words or choice a call names. */
  ownersWords: OwnersWords;
};

export const CALLER_REFUSALS = {
  crewmate: "Nothing was changed. Tasks are the first mate's: a crewmate reports on its own, and files what it found as a follow-up.",
  otherGroup: (ref: string): string => `Nothing was changed. Task ${ref} is not of your group, and a first mate acts on its own group's tasks alone.`,
  needsProject: (projects: string): string => `Nothing was changed. Name the project of this work with \`project\`: ${projects}.`,
  noProject: (named: string, projects: string): string => `Nothing was changed. "${named}" is no project of your group. Its projects are ${projects}.`,
  projectIsTheMates: "Nothing was changed. `project` is for a group's first mate, whose terminal is in no project. Run this in a terminal of that project instead.",
  fromIsTheMates: "Nothing was changed. `from` is for a group's first mate. Leave it out.",
  needsFrom: (field: string): string => `Nothing was changed. \`${field}\` counts only with \`from\`: message:<id> of the captain's message, or the id of the card they answered. With neither, ask on a card.`,
  noWords: (why: string): string => `Nothing was changed. ${why}`,
  otherGroupsCrew: "`--group` names another group. A first mate sends on its own group's crewmates: leave it out.",
} as const;

/** The fields of the calls that name tasks. */
const REFS = ["task", "task_id", "from", "to", "replaced_by", "carried_by", "blocked_by"] as const;
const refsIn = (params: Record<string, unknown>, isLink: boolean): string[] =>
  REFS.filter((name) => name !== "from" || isLink).flatMap((name) => {
    const value = params[name];
    return (Array.isArray(value) ? value : [value]).filter((ref): ref is string => typeof ref === "string" && ref.trim() !== "");
  });

export function whoCalls({ ownTask, mateOf, index, groupOfTask, group, ownersWords }: WhoCallsOptions): WhoCalls {
  const of: WhoCalls["of"] = (caller, tabs) => {
    const groupId = mateOf(caller, tabs);
    if (groupId !== undefined) return { is: "mate", groupId };
    return ownTask(caller, tabs) ? { is: "crewmate" } : { is: "other" };
  };
  const no = (refusal: string): Refusal => ({ ok: false, refusal });

  return {
    of,
    async admit(caller, tabs, given, makes) {
      const who = of(caller, tabs);
      const tab = tabs.find(({ tabId }) => tabId === caller.tabId);
      const agent: TaskAgent = { tabId: caller.tabId, ...(tab?.sessionId ? { sessionId: tab.sessionId } : {}), ...(who.is === "mate" ? { mateOf: who.groupId } : {}) };
      if (who.is === "crewmate") return no(CALLER_REFUSALS.crewmate);
      const isLink = "to" in given;
      const { project: named, ...rest } = given;
      const params = { ...rest };
      if (!isLink) delete params.from;
      if (who.is === "other") {
        if (named !== undefined) return no(CALLER_REFUSALS.projectIsTheMates);
        if (!isLink && given.from !== undefined) return no(CALLER_REFUSALS.fromIsTheMates);
        return { ok: true, projectId: projectOf(caller, tab), agent, params };
      }

      const { groupId } = who;
      for (const ref of refsIn(given, isLink)) {
        const rows = index.named(ref.trim());
        // One that names no task at all is refused by the call itself, in its own words.
        if (rows.length > 0 && !rows.some((row) => groupOfTask(row) === groupId)) return no(CALLER_REFUSALS.otherGroup(ref));
      }
      const { captain_words: words, confirm } = given as Partial<SettleParams>;
      const claimed = words?.trim() ? "captain_words" : confirm === true ? "confirm" : undefined;
      if (claimed !== undefined) {
        const from = typeof given.from === "string" ? given.from.trim() : "";
        if (from === "") return no(CALLER_REFUSALS.needsFrom(claimed));
        const heard = ownersWords(groupId, from);
        if (typeof heard === "string") return no(CALLER_REFUSALS.noWords(heard));
      }
      if (!makes) return { ok: true, projectId: WORKSPACE_OWNER_ID, agent, params };
      const projects = (await group(groupId))?.projects ?? [];
      const list = projects.map(({ id, name }) => (id === name ? id : `${id} (${name})`)).join(", ");
      if (typeof named !== "string" || named.trim() === "") return no(CALLER_REFUSALS.needsProject(list));
      const project = projects.find(({ id }) => id === named.trim()) ?? projects.find(({ name }) => name.toLowerCase() === named.trim().toLowerCase());
      return project ? { ok: true, projectId: project.id, agent, params } : no(CALLER_REFUSALS.noProject(named, list));
    },
    steerRefusal(who, row) {
      if (who.is === "crewmate") return CALLER_REFUSALS.crewmate;
      return who.is === "mate" && row && groupOfTask(row) !== who.groupId ? CALLER_REFUSALS.otherGroup(row.key) : undefined;
    },
  };
}
