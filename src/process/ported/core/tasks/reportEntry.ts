import { cutText } from "@shared/textCut";

/**
 * How many characters of a report's needs_firstmate, waiting_on_captain
 * reason and check_back waiting_for reach the first mate and the task's
 * wait. A longer one is delivered cut, with its counts and where to read
 * the rest, and its report's entry keeps it whole (`ReportEntry.whole`).
 */
export const DELIVERED_ASK_LIMIT = 4000;

/** A report's asks kept whole on its entry because their delivered copies were cut. */
export type WholeAsks = { needsFirstmate?: string; waitReason?: string; waitingFor?: string };

/**
 * `words` as delivered: whole up to the limit, otherwise its first
 * characters and a mark naming the counts and the read that returns the
 * whole, which `whole` then carries for the report's entry.
 */
export function deliveredAsk(
  words: string,
  field: string,
  taskKey: string,
): { delivered: string; whole?: string } {
  if (words.length <= DELIVERED_ASK_LIMIT) return { delivered: words };
  const shown = cutText(words, DELIVERED_ASK_LIMIT);
  return {
    delivered: `${shown} [cut: ${field} shows ${shown.length} of its ${words.length} characters; the whole is on this report: tasks key ${taskKey} field reports]`,
    whole: words,
  };
}
