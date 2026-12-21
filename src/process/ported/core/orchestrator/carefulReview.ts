import { formatDurationShort } from "@shared/quotaSignals";

/**
 * The version of Careful work that waits for its independent review:
 * committed with no pass covering it, or, with `effects`, where those
 * exact effects were asked and wait for a review there to clear them.
 */
export type CarefulReviewOwed = { head: string; effects?: string[] };


/**
 * A review of the task whose start was refused (`TaskStarts.returnStart`'s
 * failed outcome: a start notice and back on request), such as one refused
 * because its account's allowance was spent. Nothing retries it, so it
 * reads nothing and counts as no open review; only the first mate's start
 * of that same review clears it. `waitedMs` runs from its first refusal.
 */
export type UnstartedReview = { key: string; reason: string; waitedMs: number };


/** The exact effects a review is owed for, named by their request ids. */
export function effectList(effects: readonly string[]): string {
  // i18n-exempt: served to the first mate, stays English
  return `${effects.length === 1 ? "exact effect" : "exact effects"} ${effects.join(", ")}`;
}

/** What the first mate is told of a refused review, in a wake or its crew line. */
export function unstartedReviewWords(review: UnstartedReview): string {
  // i18n-exempt: served to the first mate, stays English
  return `its review ${review.key} could not start (${review.reason}) and has waited ${formatDurationShort(review.waitedMs)} since its start was first refused; nothing retries it, so start ${review.key} when it can rather than filing another review`;
}
