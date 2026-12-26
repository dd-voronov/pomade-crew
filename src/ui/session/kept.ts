// What a session's view leaves when it goes from the screen, rolled up to a line or behind another popup, and finds when it
// is back: the words and files in its box, what was open, and where the Owner read. In memory, for as long as the page lives.

import type { SessionAnswer, SessionKey } from "../../engine/sessionApi";
import type { Chosen } from "./chosenFiles";
import type { HeldLines } from "./heldLines";

export type Kept = {
  draft: string;
  files: readonly Chosen[];
  /** The folds and the pictures that were opened. */
  open: ReadonlySet<string>;
  held?: HeldLines | undefined;
  answer?: SessionAnswer;
  /** The heights the lines were drawn at. */
  heights: Map<string, number>;
  /** Where it stood, away from its end. */
  top?: number | undefined;
};

/** Whether its box holds nothing of the Owner's. */
export const isBlank = ({ draft, files }: Kept): boolean => draft.trim() === "" && files.length === 0;

/** The lines of this many sessions stay; a draft always does. */
const LINES_OF = 6;
const all = new Map<string, Kept>();

export const nameOf = ({ groupId, lane, past }: SessionKey): string => [groupId, lane, ...(past === undefined ? [] : [past])].join("/");

export function keptOf(key: SessionKey): Kept {
  const name = nameOf(key);
  const kept = all.get(name) ?? { draft: "", files: [], open: new Set<string>(), heights: new Map<string, number>() };
  all.delete(name);
  all.set(name, kept);
  for (const each of [...all.values()].slice(0, -LINES_OF)) {
    delete each.held;
    delete each.answer;
    each.heights.clear();
  }
  return kept;
}
