
/**
 * How the captain's words or choice reached the app when not from the
 * window (docs/axi-commands.md, "Crew from your terminal"): `command`
 * is the captain's own command, `pomade-crew-captain`, run by the captain, a
 * script or an agent of theirs, with the window's authority. Absent is the
 * window, or a record saved before the mark.
 */
/** The captain's own command's name, which the window and the first mate show beside its mark. */
export const CAPTAIN_COMMAND = "pomade-crew-captain";

import type { Through as CrewThrough } from "../../local/shared/through.ts";
export type Through = CrewThrough;

/**
 * A choice, a press or a thread line a call's voice made on the card in
 * front for the captain (docs/live-voice.md, "Answering the card in
 * front"): the voice did what the captain's hand would, with no first mate
 * turn between. A message is never marked so; one said on a call is
 * `spoken` instead.
 */
export const THROUGH_THE_VOICE = "voice" as const;

import type { MarkedThrough as CrewMarkedThrough } from "../../local/shared/through.ts";
export type MarkedThrough = CrewMarkedThrough;

