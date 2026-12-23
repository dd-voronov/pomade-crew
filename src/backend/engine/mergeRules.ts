// The rules of a merge that nobody pressed, for one group's engine: the project merges automatically, or the first mate
// merges. The Owner's standing directions may take it back to them, and lists that cannot be read take back every one.
// Code reads the words (`src/directions/ratings.ts`), and what it cannot read asks.

import type { EngineMerge, EngineMergeRules } from "../../engine/contract.ts";
import { asksFirst, ratingNames, type Ratings, ratingsIn, speaksOfMerges, unmetIn } from "../../directions/ratings.ts";
import { shownId } from "../../directions/texts.ts";
import type { GroupDirections, NamedLine } from "./directions.ts";

type Asked = ReturnType<EngineMergeRules["asks"]>;

/** Whether the line is about work in the project at `path`. One for the first mate alone counts when it speaks of merges. */
const concerns = ({ direction: { reach, text } }: NamedLine, path: string): boolean =>
  reach.to === "everywhere" || reach.to === "group" || (reach.to === "project" ? reach.path === path && path !== "" : speaksOfMerges(text));

/** Why the line has the Owner asked, a few words after it; undefined when it does not. */
function askedBy(text: string, ratings: Ratings): string | undefined {
  const read = ratingsIn(text);
  if (read.names === "none") return asksFirst(text) ? "" : undefined;
  if (!read.asks) return undefined;
  if (read.names === "unclear") return " Crew cannot read which ratings it means.";
  const { missing, above } = unmetIn(read.limits, ratings);
  if (missing.length > 0) return ` The crewmate gave no rating for ${ratingNames(missing)}.`;
  return above.length > 0 ? ` Rated above that: ${ratingNames(above)}.` : undefined;
}

export function mergeRules(directions: Pick<GroupDirections, "lines">): EngineMergeRules {
  const asks = ({ project, ratings = {}, chosen }: EngineMerge): Asked => {
    let lines: readonly NamedLine[];
    try {
      lines = directions.lines();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return {
        card: `Your standing directions cannot be read now, and one of them may say to ask you, so this merge waits for you. (${why})`,
        agent: `the captain's standing directions cannot be read now (${why}), and one of them may say to ask, so the captain decides`,
      };
    }
    // What they said of this one task goes before a line for all.
    if (chosen) return undefined;
    for (const line of lines) {
      if (!concerns(line, project)) continue;
      const { text } = line.direction;
      const why = askedBy(text, ratings);
      if (why !== undefined) return { card: `Your direction “${text}” leaves this merge to you.${why}`, agent: `the direction ${shownId(line.name)}, "${text}", leaves it to the captain.${why}` };
    }
    return undefined;
  };
  return { asks };
}
