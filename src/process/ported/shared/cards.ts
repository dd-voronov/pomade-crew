
/** The longest label an author may give a card's live attachment ("View booking"). */
export const LIVE_ATTACHMENT_LABEL_MAX = 32;

/**
 * A merge card's risk assessment (FI3-1127's plan, built in FI3-1128;
 * docs/card-authoring.md "The risk chart"), as the card and its task carry
 * it: seven dimensions a person weighs before merging, each declared by the
 * crewmate that did the work at one of three levels with one line why. No overall level
 * exists. The words and the drawing's reading of it live in `./risk`.
 */
/** The dimensions, in the radar's order: clockwise from the top. */
export const RISK_DIMENSIONS = [
  "blast",
  "behavior",
  "undo",
  "evidence",
  "sensitivity",
  "novelty",
  "deps",
] as const;
export type RiskDimension = (typeof RISK_DIMENSIONS)[number];

/** A dimension's level, from least to most risk. */
export const RISK_LEVELS = ["low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** The longest line a crewmate may give for one dimension. */
export const RISK_WHY_MAX = 100;
export const TURN_IMAGES_MAX = 4;
/** Durable copy of a turn whose images the inbox cannot keep. */
export const ATTACHMENTS_DROPPED_NOTE = "[image attachments could not be kept - ask to resend]";
export function cardWord(card: { actions: readonly unknown[] }): "decision" | "note" {
  return card.actions.length > 0 ? "decision" : "note";
}
