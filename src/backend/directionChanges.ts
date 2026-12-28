// The rules every change of a standing direction by an agent or the Owner keeps, whoever brings it: a Group Leader's command
// or a group's engine. A line with the Owner's own words behind it is approved; any other is new and says who suggested
// it and why. What the Owner turned down is not suggested again.

import type { Heard } from "../directions/api.ts";
import { type Entry, oneLine } from "../directions/document.ts";
import { DIRECTION_REFUSALS as REFUSALS, sameWords } from "../directions/words.ts";
import type { Group } from "../groups/api.ts";
import { PORTED_WORDS as WORDS } from "../process/ported/core/knowledge/directions.ts";
import type { DirectionLists, ListedLine, ListOf } from "./directionLists.ts";

export const TEXT_MAX = 2000;
const WHY_MAX = 400;
/** The Group Leader in the file of the directions, which is written and read with this name. */
export const GROUP_LEADER = "the first mate";

/** Its message is the answer: nothing was changed. */
export class DirectionRefused extends Error {}
export const refuse = (message: string): never => {
  throw new DirectionRefused(message);
};

/** The list a line is in, and whom it reaches there. */
export type Place = { list: ListOf } & Pick<Entry, "mateOnly" | "project">;

/** The place of a line that is there. */
export const placeNow = ({ of, reach }: ListedLine): Place => ({
  list: of,
  mateOnly: reach.to === "first-mate",
  ...(reach.to === "project" ? { project: { name: reach.name, ...(reach.id !== null ? { id: reach.id } : {}) } } : {}),
});

export type Saved = {
  group: Group;
  /** The line it takes the place of; undefined for one more. */
  line: ListedLine | undefined;
  text: string;
  place: Place;
  /** The id an engine's agent gave a new line. */
  asked?: string;
} & ({ heard: Heard } | { heard?: undefined; suggestedBy: string; why: string });

export function directionChanges(lists: DirectionLists) {
  const gone = (line: ListedLine | undefined): never => refuse(WORDS.missing({ bare: line?.id ?? "" }));

  const suggested = (by: string, why: string): Pick<Entry, "suggestedBy" | "why"> => {
    const reason = oneLine(why);
    if (reason === "") refuse(REFUSALS.needsWhy);
    if (reason.length > WHY_MAX) refuse(REFUSALS.long("why", WHY_MAX));
    return { suggestedBy: by, why: reason };
  };

  return {
    remove(line: ListedLine, how: "dismissed" | "deleted" | "removed" | "withdrawn", heard?: Heard): void {
      if (!lists.drop(line, how, heard)) gone(line);
    },

    /** Gives the id of the line there is now. */
    save(saved: Saved): string {
      const { group, line, place, heard, asked } = saved;
      const text = oneLine(saved.text);
      if (text.length > TEXT_MAX) refuse(REFUSALS.long("text", TEXT_MAX));
      if (line && line.reach.to !== "everywhere" && place.list === null && !place.mateOnly && !place.project && !heard) refuse(WORDS.widens({ id: line.id }));
      const key = sameWords(text);
      const isSame = (words: string): boolean => sameWords(words) === key;
      if (lists.lines(group.id, group.projects).some((each) => each.id !== line?.id && isSame(each.text))) refuse(WORDS.exists());
      const before = heard ? undefined : lists.turnedDown(group.id).find((each) => isSame(each.text));
      if (before) refuse(REFUSALS.turnedDown(before.text, before.how === "removed" ? "had the first mate remove" : before.how));
      const { list, ...reach } = place;
      const entry: Entry = { text, ...reach, isNew: !heard, ...(saved.heard ? {} : suggested(saved.suggestedBy, saved.why)) };
      if (key === "" || !lists.fits(entry)) refuse(REFUSALS.form);
      const listName = list === null ? null : group.name;
      return line ? (lists.replace(line, list, listName, entry, heard) ?? gone(line)) : lists.add(list, listName, entry, heard, asked);
    },
  };
}
