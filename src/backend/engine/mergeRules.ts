// The rules of a merge that nobody pressed, for one group's engine: the project merges automatically, or the Group Leader
// merges, or the Owner chose what the group merges into main without them. Their standing directions may take it back to them, and lists that cannot be read take back every one.
// Code reads the words (`src/directions/ratings.ts`), and what it cannot read asks.

import type { EngineMerge, EngineMergeRefused, EngineMergeRules } from "../../engine/contract.ts";
import type { MergeAlone } from "../../engine/mergeAlone.ts";
import { RISK_DIMENSIONS } from "../../process/ported/shared/risk.ts";
import { asksFirst, ratingNames, type Ratings, ratingsIn, READABLE_RATINGS, speaksOfMerges, unmetIn } from "../../directions/ratings.ts";
import { shownId } from "../../directions/texts.ts";
import type { GroupDirections, NamedLine } from "./directions.ts";

/** Whether the line is about work in the project at `path`. One for the Group Leader alone counts when it speaks of merges. */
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

const refused = (card: string, agent = card): EngineMergeRefused => ({ card, agent });

/** Why this line, named for the merge, is no permission for it; undefined when it is one. */
function notUnder({ line, name, direction }: NamedLine, { project, ratings = {} }: EngineMerge): string | undefined {
  const { text, reach } = direction;
  const its = `${shownId(name)}, "${text}",`;
  if (direction.isNew) return `${its} is new: the captain has not approved it, and a new line is no permission.`;
  if (!line.heard) return `${its} is approved in the file alone. Crew has no record that the captain approved these words, and any agent can write the file. Once they said it, in a message or on a card, revise it with from.`;
  if (reach.to === "project" && (reach.path !== project || project === "")) return `${its} is not for this task's project.`;
  if (!speaksOfMerges(text)) return `${its} does not speak of merges.`;
  const read = ratingsIn(text);
  if (read.names === "unclear") return `${its} names ratings in words Crew does not read, and it guesses none. Forms it reads: ${READABLE_RATINGS}.`;
  if (read.names === "none") return asksFirst(text) ? `${its} keeps merges for the captain.` : undefined;
  const { missing, above } = unmetIn(read.limits, ratings);
  if (missing.length > 0) return `${its} needs a rating the crewmate did not give: ${ratingNames(missing)}. One that is left out never counts as low. Have it show its merge card again with its ratings.`;
  return above.length > 0 ? `${its} is not met: ${above.map((each) => `${ratingNames([each])} is rated ${ratings[each]?.level ?? "high"}`).join(", ")}.` : undefined;
}

/** `choice` is the Owner's for the group, read at every look. */
export function mergeRules(directions: Pick<GroupDirections, "lines">, choice: () => MergeAlone = () => "nothing"): EngineMergeRules {
  /** The lines now, or why the merge is the Owner's while they cannot be read. */
  const read = (): readonly NamedLine[] | EngineMergeRefused => {
    try {
      return directions.lines();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return refused(
        `Your standing directions cannot be read now, and one of them may say to ask you, so this merge waits for you. (${why})`,
        `the captain's standing directions cannot be read now (${why}), and one of them may say to ask, so the captain decides`,
      );
    }
  };
  const askedIn = (lines: readonly NamedLine[], { project, ratings = {} }: EngineMerge): EngineMergeRefused | undefined => {
    for (const line of lines) {
      if (!concerns(line, project)) continue;
      const { text } = line.direction;
      const why = askedBy(text, ratings);
      if (why !== undefined) return refused(`Your direction “${text}” leaves this merge to you.${why}`, `the direction ${shownId(line.name)}, "${text}", leaves it to the captain.${why}`);
    }
    return undefined;
  };
  return {
    asks(merge) {
      const lines = read();
      if ("card" in lines) return lines;
      // What they said of this one task goes before a line for all.
      return merge.chosen ? undefined : askedIn(lines, merge);
    },
    alone({ ratings }) {
      const now = choice();
      return now === "everything" || (now === "low" && RISK_DIMENSIONS.every((dimension) => ratings?.[dimension]?.level === "low"));
    },
    permits(merge, directionId) {
      const lines = read();
      if ("card" in lines) return lines;
      const id = directionId.trim().replace(/^d:/, "");
      const named = lines.find(({ name }) => name === id);
      if (!named) return refused(`The direction ${shownId(id)} this merge was for is gone.`, `no direction ${shownId(id)} exists now. Read your standing directions again.`);
      const not = notUnder(named, merge);
      if (not !== undefined) return refused(`The direction “${named.direction.text}” does not cover this merge.`, not);
      const { revision, text: words } = named.direction;
      return askedIn(lines.filter((line) => line !== named), merge) ?? { direction: { id, revision, words } };
    },
  };
}
