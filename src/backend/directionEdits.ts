// The Owner's hand on a line in the Directions popup: other words, or the other list. Either approves it. The line is named
// by its id, which is made of its words and its place, so a line that was changed meanwhile is not there under it: nothing
// is written then, and the answer has the line as it is now.

import type { Direction, EditedAnswer } from "../directions/api.ts";
import { oneLine } from "../directions/document.ts";
import { OWNER_REFUSALS as REFUSALS, sameWords } from "../directions/words.ts";
import type { Group } from "../groups/api.ts";
import { TEXT_MAX } from "./directionChanges.ts";
import { type DirectionLists, type ListedLine, shownLine } from "./directionLists.ts";

export type DirectionEdits = {
  edit(group: Group, id: string, words: string, seen: readonly string[]): EditedAnswer;
  move(group: Group, id: string, to: Direction["list"], seen: readonly string[]): EditedAnswer;
};

export function directionEdits(lists: DirectionLists): DirectionEdits {
  const linesOf = ({ id, projects }: Group): ListedLine[] => lists.lines(id, projects);

  /**
   * What became of a line: what Crew's record says it was replaced with. A change by hand is not on the record: then it is
   * the one line the Owner has not seen, when no other of those they saw is gone.
   */
  const lineAfter = (group: Group, id: string, seen: readonly string[]): ListedLine | undefined => {
    const events = lists.events(group.id);
    const lines = linesOf(group);
    let after = id;
    // The two lists' records tell nothing of the order of what was done at the same moment.
    const left = new Set(events);
    for (let next = events.filter((event) => event.before?.id === id).at(-1); next; ) {
      const { at } = next;
      left.delete(next);
      after = next.id;
      next = [...left].find((event) => event.before?.id === after && event.at >= at);
    }
    const recorded = lines.find((line) => line.id === after);
    if (recorded) return recorded;
    const [unseen, ...others] = lines.filter((line) => !seen.includes(line.id));
    const isOnlyOneGone = seen.every((each) => each === id || lines.some((line) => line.id === each));
    const isOther = events.some((event) => (event.id === after && (event.kind === "deleted" || event.kind === "dismissed" || event.kind === "removed" || event.kind === "withdrawn")) || (event.id === unseen?.id && event.kind === "added"));
    return unseen && others.length === 0 && isOnlyOneGone && !isOther ? unseen : undefined;
  };
  const gone = (group: Group, id: string, seen: readonly string[]): EditedAnswer => {
    const now = lineAfter(group, id, seen);
    return { status: "gone", ...(now ? { now: shownLine(now) } : {}) };
  };
  const refused = (refusal: string): EditedAnswer => ({ status: "refused", refusal });
  /** Whether another line of the group's says the same. */
  const isAgain = (group: Group, id: string, words: string): boolean => linesOf(group).some((line) => line.id !== id && sameWords(line.text) === sameWords(words));

  return {
    edit(group, id, words, seen) {
      const line = linesOf(group).find((each) => each.id === id);
      if (!line) return gone(group, id, seen);
      if (sameWords(words) === "") return refused(REFUSALS.noWords);
      if (oneLine(words).length > TEXT_MAX) return refused(REFUSALS.long(TEXT_MAX));
      if (isAgain(group, id, words)) return refused(REFUSALS.again);
      const made = lists.reword(line, words);
      if (made === "gone") return gone(group, id, seen);
      return made === "unfit" ? refused(REFUSALS.brackets) : { status: "done", id: made.id };
    },
    move(group, id, to, seen) {
      const line = linesOf(group).find((each) => each.id === id);
      if (!line) return gone(group, id, seen);
      const { reach, text } = line;
      if (reach.to !== "everywhere" && reach.to !== "group") return refused(REFUSALS.notMoved);
      // A new line put where it is already: the Owner has said whom it is for.
      if (to === line.list) return lists.keep(line) ? { status: "done", id } : gone(group, id, seen);
      if (isAgain(group, id, text)) return refused(REFUSALS.again);
      const list = to === "everywhere" ? null : group.id;
      const made = lists.replace(line, list, list === null ? null : group.name, { text, mateOnly: false, isNew: false }, { from: "window" });
      return made === undefined ? gone(group, id, seen) : { status: "done", id: made };
    },
  };
}
