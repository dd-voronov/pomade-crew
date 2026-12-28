// What the backend answers about standing directions, a method each of the manifest's `api` (`src/directions/api.ts`).
// All of them answer this app alone. Keep, Dismiss, Delete, an edit and a move are the Owner's acts on Crew's
// screen, and no command has a verb for them.

import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import type { ApiHandler } from "pomade-kit/sdk";

import { type DirectionChange, DIRECTION_METHODS, type DirectionsAnswer, type EditedAnswer, type ReviewedAnswer, type ServedAnswer } from "../directions/api.ts";
import { DIRECTION_REFUSALS } from "../directions/words.ts";
import type { Group } from "../groups/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { closedToOthers } from "./closedToOthers.ts";
import { directionEdits } from "./directionEdits.ts";
import { type DirectionLists, type ListedLine, listPathOf, shownLine } from "./directionLists.ts";
import type { GroupLeaderDirections } from "./groupLeaderDirections.ts";
import { asJson, callerOf, invalid, neededText, type Params, paramsOf, textOf } from "./params.ts";

export type OwnersDirectionsOptions = {
  lists: DirectionLists;
  /** The group with this id as Pomade has it now; undefined when there is none. */
  group: (groupId: string) => Promise<Group | undefined>;
  changed: () => void;
};
export type DirectionServiceOptions = OwnersDirectionsOptions & {
  groupLeader: GroupLeaderDirections;
  /** Pomade's agent tabs. */
  tabs: () => Promise<readonly AgentTabInfo[]>;
};

const answer = (value: DirectionsAnswer | ReviewedAnswer | EditedAnswer | CrewmateAnswer | ServedAnswer): JsonValue => asJson(value);

function changeIn(raw: unknown): DirectionChange {
  const params = paramsOf(raw as JsonValue);
  const given = Object.fromEntries(["from", "why", "suggested_by", "scope"].flatMap((name) => { const text = textOf(params, name); return text === undefined ? [] : [[name, text]]; }));
  switch (params.op) {
    case "add":
      return { op: "add", ...given, scope: neededText(params, "scope"), text: neededText(params, "text") };
    case "replace":
      return { op: "replace", ...given, id: neededText(params, "id"), text: neededText(params, "text") };
    case "remove":
      return { op: "remove", ...given, id: neededText(params, "id") };
    default:
      return invalid("op is one of add, replace, remove.");
  }
}

/** What the Owner reads and does on the screen. */
export function ownersDirections({ lists, group, changed }: OwnersDirectionsOptions): Record<string, ApiHandler> {
  const edits = directionEdits(lists);
  /** A line with other words or in the other list. */
  const editing =
    (act: (found: Group, id: string, params: Params, seen: readonly string[]) => EditedAnswer): ApiHandler =>
    async (raw) => {
      const params = paramsOf(raw);
      const id = neededText(params, "id");
      const found = await group(neededText(params, "groupId"));
      if (!found) return answer({ status: "missing" });
      const { seen } = params;
      const made = act(found, id, params, Array.isArray(seen) ? seen.filter((each) => typeof each === "string") : []);
      if (made.status === "done") changed();
      return answer(made);
    };
  /** An act of the Owner's on one line. */
  const reviewing =
    (act: (line: ListedLine) => boolean | string): ApiHandler =>
    async (raw) => {
      const params = paramsOf(raw);
      const id = neededText(params, "id");
      const found = await group(neededText(params, "groupId"));
      if (!found) return answer({ status: "missing" });
      const line = lists.lines(found.id, found.projects).find((each) => each.id === id);
      const done = line ? act(line) : false;
      if (typeof done === "string") return answer({ status: "refused", refusal: done });
      if (!done) return answer({ status: "gone" });
      changed();
      return answer({ status: "done" });
    };

  return closedToOthers(
    {
      [DIRECTION_METHODS.list]: async (raw) => {
        const found = await group(neededText(paramsOf(raw), "groupId"));
        if (!found) return answer({ status: "missing" });
        const lines = lists.lines(found.id, found.projects).map(shownLine);
        const [fresh, rest] = [lines.filter(({ isNew }) => isNew), lines.filter(({ isNew }) => !isNew)];
        return answer({ status: "ok", lines: [...fresh, ...rest], newCount: fresh.length, files: { everywhere: listPathOf(null), group: listPathOf(found.id) } });
      },
      // A line whose approval is on the record stays as it is; one that has it in the file alone gets it there.
      [DIRECTION_METHODS.keep]: reviewing((line) => (!line.isNew && line.heard !== undefined) || lists.keep(line)),
      [DIRECTION_METHODS.dismiss]: reviewing((line) => (line.isNew ? lists.drop(line, "dismissed") : DIRECTION_REFUSALS.notNew)),
      [DIRECTION_METHODS.delete]: reviewing((line) => lists.drop(line, "deleted")),
      [DIRECTION_METHODS.edit]: editing((found, id, params, seen) => edits.edit(found, id, neededText(params, "text"), seen)),
      [DIRECTION_METHODS.move]: editing((found, id, { to }, seen) => (to === "everywhere" || to === "group" ? edits.move(found, id, to, seen) : invalid("to is one of everywhere, group."))),
    },
    [],
  );
}

/** Those, and what a Group Leader in a terminal calls. */
export function directionService({ groupLeader, tabs, ...owners }: DirectionServiceOptions): Record<string, ApiHandler> {
  const caller = (params: Params) => callerOf(params) ?? invalid("caller is missing.");
  const mates = closedToOthers(
    {
      [DIRECTION_METHODS.change]: async (raw) => {
        const params = paramsOf(raw);
        return answer(await groupLeader.change(caller(params), changeIn(params.params), await tabs()));
      },
      [DIRECTION_METHODS.read]: async (raw) => answer(await groupLeader.read(caller(paramsOf(raw)), await tabs())),
    },
    [],
  );
  return { ...ownersDirections(owners), ...mates };
}
