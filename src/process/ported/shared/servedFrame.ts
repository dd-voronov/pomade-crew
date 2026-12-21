
/**
 * Who a served wake or user segment came from - the frame's finer sub-type
 * (`ServedOrigin`).
 * `captain` is the captain's own words (a `user` segment); every other
 * origin is a `wake`: `crewmate-report` a crewmate's report (the row's ref
 * names the task), `scheduled` a schedule firing, `supervision` a fleet
 * event supervision escalated, `agent` any other host operation. Stamped by
 * the host at the emitting call site, never read out of a body.
 */
export const SERVED_ORIGINS = [
  "captain",
  "crewmate-report",
  "scheduled",
  "supervision",
  "agent",
] as const;

export type ServedOrigin = (typeof SERVED_ORIGINS)[number];


/**
 * U+2064 INVISIBLE PLUS: the cut around a person's typed words in a served
 * input. The host writes one on each side of the words it renders
 * (`typedWords`), and each backend, as it builds the model's message, cuts
 * the text into text blocks at every mark and drops the marks
 * (`servedTextBlocks`), so the words reach the model as a text block of
 * their own. Everything that keeps the input - the frame, the inbox row,
 * the session record, a read's hash, an order to another computer - keeps
 * the one marked string. A cut says nothing about who wrote a block: the
 * frame's headers alone carry provenance, so a mark that came in quoted
 * text costs only an extra cut.
 */
export const SERVED_WORDS_MARK = String.fromCharCode(0x2064);

/** The words between their two marks, with any mark of their own removed. */
export function typedWords(words: string): string {
  return `${SERVED_WORDS_MARK}${words.split(SERVED_WORDS_MARK).join("")}${SERVED_WORDS_MARK}`;
}

