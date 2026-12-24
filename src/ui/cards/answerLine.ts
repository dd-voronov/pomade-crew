import type { SavedCard } from "pomade-kit/cards";

import type { CardLine } from "../../cards/api";
import { ownWords } from "../../cards/notes";

/** The number of the line an answer's words become; the thread's own start at one. */
const ANSWER_LINE = 0;

/**
 * The words that came with an answer are the last thing said, before the comments that came with them. On a card of the
 * crew's own sessions (`isOwn`) they have the comments in them already, quoted as in any line.
 */
export function withAnswer(thread: readonly CardLine[], saved: SavedCard, isOwn: boolean): readonly CardLine[] {
  if (saved.state !== "answered" || !saved.answered.words) return thread;
  const { words, at } = saved.answered;
  // The crew's own sessions may have them in the thread already.
  if (thread.some((line) => line.who === "captain" && line.at >= at && line.text === words)) return thread;
  const after = thread.findIndex((line) => line.at >= at);
  const index = after < 0 ? thread.length : after;
  return [...thread.slice(0, index), { number: ANSWER_LINE, who: "captain", text: isOwn ? words : ownWords(words), at }, ...thread.slice(index)];
}
