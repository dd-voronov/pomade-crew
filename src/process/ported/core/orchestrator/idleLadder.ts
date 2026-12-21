import { formatDurationShort } from "@shared/quotaSignals";
/**
 * The wakes a crewmate's unanswered request gets (FI3-714): the report's
 * own, then two reminders, thirty minutes apart, and nothing after them.
 */
export const ASKED_WAKES = 3;

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 896
  stallFact: ({ now, stalled }: { now: number; stalled: { since: number; wakes: number } }) =>
    `stalled ${formatDurationShort(now - stalled.since)} · ${stalled.wakes} wake${stalled.wakes === 1 ? "" : "s"}`,
  // upstream line 944
  jobBoundReason: () =>
      "a background job ran past its bound, so it no longer counts as the task moving.",
  // upstream line 1276
  nudgeReason: ({ threadUnanswered, note }: { threadUnanswered: boolean; note: object | undefined }) =>
      threadUnanswered
        ? "the captain wrote under its card and nothing will deliver an answer; nudged the crewmate."
        : `idle with nothing running, nothing queued and ${note ? "only a note" : "no card"} up; nudged the crewmate.`,
  // upstream line 1332
  wakeReason: ({ turn, count, note, wait }: { turn: string; count: number; note: object | undefined; wait: object | undefined }) =>
      turn === "asked"
        ? count >= ASKED_WAKES
          ? "the first mate has not acted on its crewmate's request since the first reminder; reminded it a last time."
          : count <= 1
            ? "its crewmate declared its work finished and the captain read its card; woke the first mate for its close."
            : "the first mate has not acted on its crewmate's request since the report that asked woke it; reminded it."
        : turn === "owed"
          ? count >= 2
            ? "the first wake about this held task went ignored; woke the first mate again."
            : "held for the captain with no card up; woke the first mate for the card."
          : count >= 2
            ? "the first wake about this idle crewmate went ignored; woke the first mate again."
            : `idle with nothing running, nothing queued and ${note ? "only a note" : "no card"} up, ${wait ? "after reporting a wait with an end, which takes no nudge" : "after a nudge"}; woke the first mate.`,
  // upstream line 1538
  answerGateReason: () =>
    "captain",
  // upstream line 1585
  cardGoneText: () =>
            "its card is gone",
};
