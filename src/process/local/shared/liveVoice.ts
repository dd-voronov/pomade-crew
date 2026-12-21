// Crew's stand-in for upstream `src/shared/liveVoice.ts`, which the ported live voice prompt reads
// only for the type of the place a card stood before a voice move brought it forward.

/** Where a card a voice move brought to the front stood before it: put aside, or held back by the window's project focus. */
export type VoiceMovePlace = "aside" | "held-back";
