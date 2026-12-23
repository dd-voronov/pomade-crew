// What the backend answers about standing directions, a method each of the manifest's `api` (`src/directions/api.ts`).
// All of them answer this app alone. Keep, Dismiss and Delete are the Owner's acts on Crew's screen, and no command has
// a verb for them.

import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import type { ApiHandler } from "pomade-kit/sdk";

import { type Direction, type DirectionChange, DIRECTION_METHODS, type DirectionsAnswer, type ReviewedAnswer, type ServedAnswer } from "../directions/api.ts";
import { DIRECTION_REFUSALS } from "../directions/words.ts";
import type { Group } from "../groups/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { closedToOthers } from "./closedToOthers.ts";
import { type DirectionLists, type ListedLine, listPathOf } from "./directionLists.ts";
import type { FirstMateDirections } from "./firstMateDirections.ts";
import { asJson, callerOf, invalid, neededText, type Params, paramsOf, textOf } from "./params.ts";

export type OwnersDirectionsOptions = {
  lists: DirectionLists;
  /** The group with this id as Pomade has it now; undefined when there is none. */
  group: (groupId: string) => Promise<Group | undefined>;
  changed: () => void;
};
export type DirectionServiceOptions = OwnersDirectionsOptions & {
  firstMate: FirstMateDirections;
  /** Pomade's agent tabs. */
  tabs: () => Promise<readonly AgentTabInfo[]>;
};

const answer = (value: DirectionsAnswer | ReviewedAnswer | CrewmateAnswer | ServedAnswer): JsonValue => asJson(value);

const shown = ({ of: _of, heard: _heard, ...line }: ListedLine): Direction => line;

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
        const lines = lists.lines(found.id, found.projects).map(shown);
        const [fresh, rest] = [lines.filter(({ isNew }) => isNew), lines.filter(({ isNew }) => !isNew)];
        return answer({ status: "ok", lines: [...fresh, ...rest], newCount: fresh.length, files: { everywhere: listPathOf(null), group: listPathOf(found.id) } });
      },
      // A line whose approval is on the record stays as it is; one that has it in the file alone gets it there.
      [DIRECTION_METHODS.keep]: reviewing((line) => (!line.isNew && line.heard !== undefined) || lists.keep(line)),
      [DIRECTION_METHODS.dismiss]: reviewing((line) => (line.isNew ? lists.drop(line, "dismissed") : DIRECTION_REFUSALS.notNew)),
      [DIRECTION_METHODS.delete]: reviewing((line) => lists.drop(line, "deleted")),
    },
    [],
  );
}

/** Those, and what a first mate in a terminal calls. */
export function directionService({ firstMate, tabs, ...owners }: DirectionServiceOptions): Record<string, ApiHandler> {
  const caller = (params: Params) => callerOf(params) ?? invalid("caller is missing.");
  const mates = closedToOthers(
    {
      [DIRECTION_METHODS.change]: async (raw) => {
        const params = paramsOf(raw);
        return answer(await firstMate.change(caller(params), changeIn(params.params), await tabs()));
      },
      [DIRECTION_METHODS.read]: async (raw) => answer(await firstMate.read(caller(paramsOf(raw)), await tabs())),
    },
    [],
  );
  return { ...ownersDirections(owners), ...mates };
}
