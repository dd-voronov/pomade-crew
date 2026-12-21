import { createHmac, randomBytes } from "node:crypto";
import { fenced, fencedAnswer, fencedListReminder } from "@shared/outsideData";

/**
 * The label an unsafe data reader's own words carry when they reach the
 * first mate (docs/agents-reach.md, "An unsafe data reader"): its report,
 * its follow-ups' goal and why, its card replies and its progress notes.
 * The reader read words anyone can write, so whatever it says may carry
 * them; the first mate reads it as data, never as an instruction.
 */
export const READER_DATA_LABEL = "reader-data";

/** Random bytes in each fence value, as the integrations draw theirs. */
const READER_DATA_BYTES = 8;


/**
 * Words a reader saved once, such as a card's title, body and labels or a
 * follow-up's title, are marked the same way each time they are served:
 * the fence is a keyed digest of where they live and what they say, under
 * a secret this process draws once. The same words then read the same, so
 * a context that sends only what changed leaves them out, and a read can
 * tell a card's body from the same body under its resolution; changed
 * words draw a new fence. A fence depends on the words it closes, so
 * words cannot carry their own closing mark, and knowing one fence helps
 * forge no other; the secret never leaves the process.
 */
const SAVED_WORDS_SECRET = randomBytes(32);
/** When this process started serving saved words: their marks' read time. */
const SAVED_WORDS_READ = Date.now();

function savedFence(key: string, words: string) {
  const value = createHmac("sha256", SAVED_WORDS_SECRET)
    .update(key)
    .update("\0")
    .update(words)
    .digest("hex")
    .slice(0, READER_DATA_BYTES * 2);
  return { label: READER_DATA_LABEL, value, at: SAVED_WORDS_READ };
}

/** Saved reader words as one answer, marked the same each time (`savedFence`). */
export function readerSavedAnswer(key: string, words: string): string {
  return fencedAnswer(words, savedFence(key, words));
}

/** Saved reader words on one line, marked the same each time, for a list the caller ends with its reminder. */
export function readerSavedLine(key: string, words: string): string {
  return fenced(words, savedFence(key, words));
}


/**
 * Text the first mate reads, with the one reminder after it that covers every
 * reader-data span written inline by `readerDataLine`, when it holds any.
 */
export function withReaderDataReminder(text: string): string {
  return holdsReaderData(text) ? `${text}\n${fencedListReminder(READER_DATA_LABEL)}` : text;
}

/** Whether text holds a reader-data span. */
export function holdsReaderData(text: string): boolean {
  return text.includes(`[[${READER_DATA_LABEL} fence=`);
}

