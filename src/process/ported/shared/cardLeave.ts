import { englishOf, saidPart } from "../../local/shared/i18n/said.ts";
const GOT_IT = saidPart("cardGotIt");
const ANSWER_DONE = saidPart("cardAnswerDone");
/** Got it's English, which the past card saves and the crewmate's read wake names. */
export const NOTE_GOT_IT_LABEL = englishOf(GOT_IT);
/**
 * Done's English, which an answer's past card saves and each reader words in
 * their own language (`savedButtonLabelSaid`), whatever the core speaks.
 */
export const ANSWER_DONE_LABEL = englishOf(ANSWER_DONE);
/** The id the note's button is recorded under, so its past card reads the label. */
export const NOTE_DONE_ACTION_ID = "note-done";

/**
 * The app's own way to say no on a decision (INF-3108, revised INF-9684): the
 * captain's answer "none of these choices", pressed like any choice and
 * recorded under this id, with their typed words saying why. The core adds it
 * (`withAppDecline`); no author declares it.
 */
export const DECLINE_ACTION_ID = "app-decline";
