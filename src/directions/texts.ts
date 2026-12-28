// The standing directions as an agent is given them: Infinitary's words over Crew's lines.

import { CAPTAIN_SCOPE_NAME, EVERYWHERE_SCOPE_NAME, renderDirections } from "../process/ported/core/knowledge/directions.ts";
import type { ServedDirectionRow } from "../process/local/shared/knowledge.ts";
import type { Direction, Heard } from "./api.ts";
import type { HeldDirection } from "./ended.ts";

export type HeardDirection = Direction & { heard?: Heard };

export const SCOPES = { everywhere: "everywhere", group: "group", mate: "captain" } as const;
export const SCOPE_NAMES = { everywhere: EVERYWHERE_SCOPE_NAME, group: "This group", mate: CAPTAIN_SCOPE_NAME } as const;

/** The line's scope as the Group Leader's command takes it, and its name. */
export function scopeOf({ reach }: Pick<Direction, "reach">): { scope: string; scopeName: string } {
  switch (reach.to) {
    case "everywhere":
      return { scope: SCOPES.everywhere, scopeName: SCOPE_NAMES.everywhere };
    case "group":
      return { scope: SCOPES.group, scopeName: SCOPE_NAMES.group };
    case "first-mate":
      return { scope: SCOPES.mate, scopeName: SCOPE_NAMES.mate };
    case "project":
      return { scope: reach.id ?? reach.name, scopeName: reach.name };
  }
}

/** Ids are shown to agents with this before them. */
export const shownId = (id: string): string => `d:${id}`;

const rowOf = (line: HeardDirection): ServedDirectionRow => ({
  // The words over the lines put the `d:` before it.
  id: line.id,
  text: line.text,
  ...scopeOf(line),
  ...(line.isNew ? { origin: "firstmate", authority: "guidance" } : { origin: "captain-turn", authority: "instruction", ...(line.heard ? { heard: line.heard } : {}) }),
});

/** Every line there is for the agent, whole; with none it says so. */
export const directionsText = (lines: readonly HeardDirection[]): string => renderDirections(lines.map(rowOf)) ?? "";

/** The lines as what an agent was told of them is kept. */
export const heldOf = (lines: readonly HeardDirection[]): HeldDirection[] => lines.map((line) => ({ id: line.id, text: line.text, scopeName: scopeOf(line).scopeName }));

/** Whether a crewmate in this project is given the line. */
export const reachesProject = ({ reach }: Pick<Direction, "reach">, projectId: string): boolean => reach.to === "everywhere" || reach.to === "group" || (reach.to === "project" && reach.id === projectId);
