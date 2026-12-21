import { CAPTAIN_COMMAND, type MarkedThrough, THROUGH_THE_VOICE } from "@shared/through";

/**
 * The integrations' command on a crewmate's search path (docs/axi-commands.md,
 * docs/integrations.md): every answer and the prompt line name it from here.
 */
export const INTEGRATIONS_COMMAND = "crew-integrations-axi";


/**
 * The captain's own command (docs/axi-commands.md, "Crew from your
 * terminal"; INF-1894): Crew from a terminal on the first mate's
 * computer, as the captain, entering through the connection's local door
 * with its key - never a task's. Its `note` drops an event into the inbox
 * (docs/integrations.md, "The inbox").
 */
export const INFINITARY_COMMAND = CAPTAIN_COMMAND;

/**
 * What the first mate's turn says beside the captain's words, choice or
 * click that came through his command (INF-3898 piece 2), as a panel's
 * click names its panel.
 */
export const FROM_THE_COMMAND = `from ${INFINITARY_COMMAND}`;

/**
 * What the first mate's turn says beside a choice, press or thread line a
 * call's voice made on the card in front for the captain
 * (docs/live-voice.md, "Answering the card in front").
 */
// i18n-exempt: served only to the first mate, never shown
export const SPOKEN_ON_A_CALL = "spoken on a call";

/** The words beside a captain's input marked `through`: the command's, or the call's. */
export function fromWords(through: MarkedThrough): string {
  return through === THROUGH_THE_VOICE ? SPOKEN_ON_A_CALL : FROM_THE_COMMAND;
}

