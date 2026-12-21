
/**
 * What a card body's headings ARE, in one place (delivery rigor phase 4).
 *
 * The emit-card shape lint reads them through htmlparser2, never a regex
 * over markup; completion cards have their own outline, while the rigor
 * numbers continue to read the report's five evidence headings.
 *
 * Plain and alias-free on purpose: the offline exporters import this file
 * by relative path under Node's type stripping.
 */

/** Finished code-work cards' loose outline, not the report's evidence contract. */
export const COMPLETION_CARD_HEADINGS = ["Why", "What changed", "Before", "After"] as const;
