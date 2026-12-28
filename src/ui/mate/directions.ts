// What the Directions popup shows of a group's standing directions, in words and in order. No screen here.

import type { Direction, Reach } from "../../directions/api";

/** The Group Leader, as the file of the directions names it. */
const GROUP_LEADER = "the first mate";
const CREWMATE = /^the crewmate of (.+)$/;

/** Whom a line reaches, as a heading and as the start of a sentence. */
export function reachWords(reach: Reach, group: string): string {
  switch (reach.to) {
    case "everywhere":
      return "Every group";
    case "group":
      return `The whole ${group} group`;
    case "project":
      return `Project ${reach.name}${reach.id === null ? ", not in this group" : ""}`;
    case "first-mate":
      return "Group Leader only";
  }
}

/** Under a new line: whom it reaches, and who suggested it. */
export function originWords({ reach, suggestedBy }: Direction, group: string): string {
  const words = reachWords(reach, group);
  if (suggestedBy === undefined) return words;
  const task = CREWMATE.exec(suggestedBy)?.[1];
  return `${words} · suggested by ${task !== undefined ? `${task}, through the Group Leader` : suggestedBy === GROUP_LEADER ? "Group Leader" : suggestedBy}`;
}

const ORDER: readonly Reach["to"][] = ["everywhere", "group", "project", "first-mate"];

/** The two lists, which are also the two parts a line is moved between. */
export type Place = Direction["list"];
/** The part a line can be moved to; undefined for one that is for a project or the Group Leader only, whose limit a move would take off. */
export const otherPlace = ({ reach }: Direction): Place | undefined => (reach.to === "group" ? "everywhere" : reach.to === "everywhere" ? "group" : undefined);
export const placeWords = (place: Place, group: string): string => (place === "everywhere" ? "all groups" : group);
/** Whether a line can be dropped on the part. On its own only while it is new, which approves it. */
export const takes = (place: Place, line: Direction): boolean => otherPlace(line) !== undefined && (place !== line.list || line.isNew);

export type Part = { heading: string; place?: Place; lines: Direction[] };
/** The approved lines under their headings. A heading with no line is not there, but for the two that lines are moved between, while there is one to move. */
export function approvedParts(lines: readonly Direction[], group: string): Part[] {
  const parts = new Map<string, Part>();
  const anyMoves = lines.some((line) => otherPlace(line) !== undefined);
  for (const to of ORDER) {
    if ((to === "everywhere" || to === "group") && anyMoves) {
      const heading = reachWords({ to }, group);
      parts.set(heading, { heading, place: to, lines: [] });
    }
    for (const line of lines) {
      if (line.isNew || line.reach.to !== to) continue;
      const heading = reachWords(line.reach, group);
      const part = parts.get(heading) ?? { heading, lines: [] };
      part.lines.push(line);
      parts.set(heading, part);
    }
  }
  return [...parts.values()];
}

/** A line that is being edited, with where it stood in the list and the ids of the lines there were then. `until`: the edit is over, and the line stays as it is shown for as long as this is the list. */
export type Held = { line: Direction; at: number; seen: readonly string[]; until?: readonly Direction[] | undefined };
export const stillHeld = (held: readonly Held[], lines: readonly Direction[] | undefined): Held[] => held.filter((each) => !("until" in each) || each.until === lines);
/** The lines with those that are being edited as they were and in their places, whatever another hand has done with them. */
export function withHeld(lines: readonly Direction[], held: readonly Held[]): Direction[] {
  const shown = lines.map((line) => held.find((each) => each.line.id === line.id)?.line ?? line);
  for (const { line, at } of [...held].sort((a, b) => a.at - b.at)) if (!shown.includes(line)) shown.splice(at, 0, line);
  return shown;
}

/** What is said of a line that another hand was at first; `mine`: the words the Owner wrote for it, which are shown so that they are not lost. */
export function goneWords(not: string, was: Direction, now: Direction | undefined, group: string, mine?: string): string[] {
  const written = mine === undefined ? [] : [`You wrote: “${mine}”`];
  if (!now) return [`${not}: the direction was changed or removed meanwhile. The list shows what there is now.`, ...written];
  if (now.text !== was.text) return [`${not}: the direction was changed meanwhile. It now says: “${now.text}”`, ...written];
  return [`${not}: the direction was moved meanwhile. It is now under “${now.isNew ? "New, already in use" : reachWords(now.reach, group)}”.`, ...written];
}
