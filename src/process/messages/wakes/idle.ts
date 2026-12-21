// The index entries of the idle wakes (`idleWakes`), with made-up facts each renders from.

import type { IdleFacts } from "../../ported/core/orchestrator/idleWakes.ts";
import type { FamilyIndex } from "../types.ts";

const task = { id: "task-12", title: "Score quizzes by difficulty" };

export const idleWakes: FamilyIndex<IdleFacts> = {
  "idle-nudge": {
    receiver: "crewmate",
    occasion: "A crewmate stopped with nothing running and nothing up for the captain to decide.",
    step: 9,
    sample: { kind: "idle-nudge", thread: false },
  },
  "idle-stall": {
    receiver: "first mate",
    occasion:
      "An idle crewmate stayed idle after its nudge, or was never nudged, and nobody moves it.",
    step: 9,
    sample: {
      kind: "idle-stall",
      task,
      crewmate: "Nora",
      key: "QL-12",
      idleMs: 1_800_000,
      thread: false,
      nudged: true,
      wakes: 1,
    },
    ways: [
      {
        label: "Steer the crewmate to finish",
        tool: "steer_crewmate",
        args: {
          task_id: "task-12",
          text: "Report under the five headings or say what blocks you.",
        },
      },
    ],
  },
  "idle-asked": {
    receiver: "first mate",
    occasion:
      "A crewmate asked the first mate to act, or declared its work finished, and the first mate has not acted on the task since.",
    step: 9,
    sample: {
      kind: "idle-asked",
      task,
      crewmate: "Nora",
      key: "QL-12",
      request: "merge the scoring change",
      askedMs: 1_800_000,
      wakes: 2,
    },
  },
  "finished-open": {
    receiver: "first mate",
    occasion:
      "Work its crewmate declared finished is still open an hour on, with no card up and no reminder left to come.",
    step: 9,
    sample: {
      kind: "finished-open",
      task,
      key: "QL-12",
      finishedMs: 3_600_000,
      waiting: [],
    },
  },
  "backlog-news": {
    receiver: "first mate",
    occasion: "The app's news reached a started task parked in the backlog.",
    step: 8,
    sample: {
      kind: "backlog-news",
      task,
      waitedMs: 7_200_000,
      news: "The checks on QL-11 passed.",
    },
  },
  "next-move": {
    receiver: "first mate",
    occasion:
      "Begun work waits for a start nobody gave, with no card asking the captain and no stop from them.",
    step: 9,
    sample: {
      kind: "next-move",
      task,
      key: "QL-12",
      stands: "on-request",
      begun: { why: "started" },
      standingMs: 3_600_000,
    },
  },
  "idle-owed": {
    receiver: "first mate",
    occasion: "A task held for the captain has had no card up for a while.",
    step: 9,
    sample: {
      kind: "idle-owed",
      held: "captain-gate",
      task,
      reason: "choose the quiz timer length",
      idleMs: 1_800_000,
      wakes: 1,
    },
    ways: [
      {
        label: "Ask the captain on a card",
        tool: "update_task",
        args: { task_id: "task-12", verdict: "waits for the captain's choice" },
      },
    ],
  },
  "ci-cap": {
    receiver: "first mate",
    occasion: "A retired CI round cap, read from a row an older build queued.",
    step: 9,
    sample: { kind: "ci-cap", task, rounds: 3, cap: 3, head: "abc1234" },
  },
  "review-cap": {
    receiver: "first mate",
    occasion: "A retired review round cap, read from a row an older build queued.",
    step: 9,
    sample: {
      kind: "review-cap",
      task,
      rounds: 3,
      cap: 3,
      report: "The review found one issue in the scoring code.",
    },
  },
};
