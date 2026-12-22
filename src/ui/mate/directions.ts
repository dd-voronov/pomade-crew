// What the Directions popup shows of a group's standing directions, in words and in order. No screen here.

import type { Direction, Reach } from "../../directions/api";

const FIRST_MATE = "the first mate";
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
      return "First mate only";
  }
}

/** Under a new line: whom it reaches, and who suggested it. */
export function originWords({ reach, suggestedBy }: Direction, group: string): string {
  const words = reachWords(reach, group);
  if (suggestedBy === undefined) return words;
  const task = CREWMATE.exec(suggestedBy)?.[1];
  return `${words} · suggested by ${task !== undefined ? `${task}, through the first mate` : suggestedBy === FIRST_MATE ? "First mate" : suggestedBy}`;
}

const ORDER: readonly Reach["to"][] = ["everywhere", "group", "project", "first-mate"];

/** The approved lines under their headings; a heading with no line is not there. */
export function approvedParts(lines: readonly Direction[], group: string): { heading: string; lines: Direction[] }[] {
  const parts = new Map<string, Direction[]>();
  for (const to of ORDER) {
    for (const line of lines) {
      if (line.isNew || line.reach.to !== to) continue;
      const heading = reachWords(line.reach, group);
      parts.set(heading, [...(parts.get(heading) ?? []), line]);
    }
  }
  return [...parts].map(([heading, of]) => ({ heading, lines: of }));
}
