// The index entries of the report wakes (`reportWakes`), with made-up facts each renders from.

import type { ReportFacts } from "../../ported/core/orchestrator/reportWakes.ts";
import type { FamilyIndex } from "../types.ts";

const task = { id: "QL-12", title: "Add a timer to each quiz" };
const review = { id: "QL-13", title: "Review of QL-12" };

export const reportWakes: FamilyIndex<ReportFacts> = {
  "review-handoff": {
    receiver: "crewmate",
    occasion:
      "The host hands a review's result to its builder, or a builder's new version to its reviewer.",
    step: 9,
    sample: {
      kind: "review-handoff",
      from: "QL-13",
      head: "abc1234",
      stage: "fix",
      excerpt: "Two findings to fix before the next round.",
      findings: ["The timer keeps running after the quiz ends."],
    },
  },
  "requested-response": {
    receiver: "first mate",
    occasion: "A crewmate submitted the response a request asked of it.",
    step: 4,
    sample: {
      kind: "requested-response",
      requestId: "req-1",
      responseId: "resp-1",
      taskId: "QL-12",
      contributorTask: "QL-14",
      status: "answered",
      question: "Which quizzes need a timer?",
      excerpt: "Only the timed practice quizzes.",
    },
  },
  "response-missing": {
    receiver: "first mate",
    occasion:
      "A crewmate ended its turn after taking a request without submitting its response.",
    step: 4,
    sample: {
      kind: "response-missing",
      requestId: "req-1",
      taskId: "QL-14",
      turnId: "turn-3",
      references: { inboxId: 7, startedAt: 1_766_300_000_000 },
      question: "Which quizzes need a timer?",
    },
  },
  report: {
    receiver: "first mate",
    occasion: "A crewmate's report reaches the first mate.",
    step: 4,
    sample: {
      kind: "report",
      task,
      crewmate: "Nora",
      excerpt: "The timer is in and its tests pass.",
      filed: [],
      cards: [{ id: "card-1", word: "merge", title: "Merge the quiz timer" }],
      finished: true,
    },
  },
  "review-orphan": {
    receiver: "first mate",
    occasion:
      "A reviewer reported and the task it reviewed is no longer on record.",
    step: 9,
    sample: {
      kind: "review-orphan",
      task: review,
      crewmate: "Nora",
      excerpt: "The change reads well.",
    },
  },
  "review-unstated": {
    receiver: "first mate",
    occasion:
      "A reviewer reported with no typed review record, so no verdict was recorded.",
    step: 9,
    sample: {
      kind: "review-unstated",
      task: review,
      builder: task,
      crewmate: "Nora",
      excerpt: "Looks fine to me.",
    },
  },
  "review-verdict": {
    receiver: "first mate",
    occasion: "A reviewer reported a findings or blocked verdict.",
    step: 9,
    sample: {
      kind: "review-verdict",
      task: review,
      builder: task,
      crewmate: "Nora",
      verdict: "blocked",
      excerpt: "The timer cannot be tested without a clock seam.",
      findings: ["No way to fake the clock in tests."],
      cards: [],
    },
  },
};
