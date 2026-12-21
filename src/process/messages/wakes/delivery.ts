// The index entries of the delivery wakes (`deliveryWakes`), with made-up facts each renders from.

import type { DeliveryFacts } from "../../ported/core/orchestrator/deliveryWakes.ts";
import type { FamilyIndex } from "../types.ts";

export const deliveryWakes: FamilyIndex<DeliveryFacts> = {
  "kept-merge-stopped": {
    receiver: "crewmate",
    occasion:
      "The captain's kept merge of an approved change stopped on a conflict, a version past the approved one, or a removal from the host's merge queue.",
    step: 9,
    sample: {
      kind: "kept-merge-stopped",
      issuer: "captain",
      wait: "conflict",
      head: "abc1234",
      place: "GitHub",
      text: "This branch has conflicts that must be resolved.",
    },
  },
  "secrets-use-started": {
    receiver: "crewmate",
    occasion: "The captain allowed a use of secrets the crewmate asked for, and its program started.",
    step: "none",
    sample: { kind: "secrets-use-started", request: "use-1" },
  },
  "secrets-use-ended": {
    receiver: "crewmate",
    occasion: "A use of secrets the crewmate asked for ended, and its receipt is ready.",
    step: "none",
    sample: {
      kind: "secrets-use-ended",
      receipt: { request: "use-1", state: "completed", exitCode: 0 },
    },
  },
  "secrets-ask-ended": {
    receiver: "first mate or crewmate",
    occasion: "An agent's ask to keep a secret ended: kept, not kept, or withdrawn.",
    step: "none",
    sample: {
      kind: "secrets-ask-ended",
      ended: {
        ask: "ask-1",
        state: "kept",
        secrets: [{ ref: "secret-1", name: "QUIZLAB_TOKEN", place: "quizlab", version: 1 }],
      },
    },
  },
  "secrets-bring-ended": {
    receiver: "crewmate",
    occasion: "A bring of secrets from another tool, asked by the crewmate, ended.",
    step: "none",
    sample: {
      kind: "secrets-bring-ended",
      ended: {
        bring: "bring-1",
        state: "kept",
        secrets: [
          { name: "QUIZLAB_TOKEN", place: "quizlab", outcome: "kept", ref: "secret-1", version: 1 },
        ],
      },
    },
  },
  settled: {
    receiver: "first mate",
    occasion:
      "The host ran a settle the captain chose on a card (merge, land, or discard) and has its outcome.",
    step: 9,
    sample: {
      kind: "settled",
      issuer: "captain",
      task: { id: "task-1", title: "Add a timer to QuizLab rounds" },
      chose: "merge",
      outcome: "merged PR #12 at abc1234",
    },
  },
  "repair-assessed": {
    receiver: "crewmate",
    occasion:
      "An independent assessment of a repair the crewmate declared unknown ended the task's kept merge approval.",
    step: 9,
    sample: {
      kind: "repair-assessed",
      head: "abc1234",
      verdict: "changed-work",
      excerpt: "The repair also changed the scoring rules.",
    },
  },
  "main-check-observed": {
    receiver: "crewmate",
    occasion:
      "A run of checks finished on the branch work goes into, which a task's baseline wait watches.",
    step: 8,
    sample: {
      kind: "main-check-observed",
      checks: [{ name: "test", state: "success" }],
      sha: "abc1234",
    },
  },
  "main-check-passed": {
    receiver: "crewmate",
    occasion: "A check a task's baseline wait watched passed on the branch work goes into.",
    step: 8,
    sample: { kind: "main-check-passed", check: "test", sha: "abc1234def5678" },
  },
  "base-approval-ended": {
    receiver: "crewmate",
    occasion: "The earlier part whose approved version the task started on lost that approval.",
    step: 8,
    sample: {
      kind: "base-approval-ended",
      base: { key: "QL-11", title: "Store quiz scores", head: "abc1234" },
    },
  },
  "base-moved": {
    receiver: "crewmate",
    occasion:
      "The earlier part whose approved version the task started on is approved at a newer version.",
    step: 8,
    sample: {
      kind: "base-moved",
      base: { key: "QL-11", title: "Store quiz scores", branch: "ql-11-scores" },
      from: "abc1234",
      to: "def5678",
    },
  },
  "base-closed-unmerged": {
    receiver: "crewmate",
    occasion:
      "The earlier part whose approved version the task started on closed without merging.",
    step: 8,
    sample: {
      kind: "base-closed-unmerged",
      base: { key: "QL-11", title: "Store quiz scores", head: "abc1234" },
      closed: "dropped",
    },
  },
  "dependency-closed": {
    receiver: "crewmate",
    occasion: "Work an active task waited on closed, done or dropped.",
    step: 8,
    sample: {
      kind: "dependency-closed",
      dependency: { key: "QL-11", title: "Store quiz scores", pullRequest: 11 },
      closed: "done",
      wait: "blocks",
    },
  },
  "wait-moved": {
    receiver: "crewmate",
    occasion:
      "The task the crewmate waited on was dropped and its work goes on in another task, so the wait moved there.",
    step: 8,
    sample: {
      kind: "wait-moved",
      dependency: { key: "QL-14", title: "Store quiz scores again" },
      replaced: { key: "QL-11", title: "Store quiz scores" },
    },
  },
  "merge-line": {
    receiver: "crewmate",
    occasion:
      "The captain's kept merge approval of a change waits in the project's batch line or the host's merge queue.",
    step: "none",
    sample: { kind: "merge-line", line: "queue", head: "abc1234" },
  },
  "merge-continued": {
    receiver: "crewmate",
    occasion:
      "A merge the crewmate's merge card asked for finished, or was refused, and the task is still open.",
    step: 9,
    sample: {
      kind: "merge-continued",
      ok: true,
      change: "PR #12",
      head: "abc1234",
      open: "PR #13 is still open",
      text: "Merged PR #12.",
    },
  },
  "external-merge": {
    receiver: "crewmate",
    occasion:
      "The host saw the task's pull request merged outside the app, and the task stays open.",
    step: 9,
    sample: { kind: "external-merge", change: "PR #12", head: "abc1234" },
  },
  "contribution-updated": {
    receiver: "crewmate",
    occasion: "The host saw new activity on a contribution the task sent to another project.",
    step: "none",
    sample: { kind: "contribution-updated", change: "PR #40 on nora/quiz-tools", state: "open" },
  },
  "pull-comments": {
    receiver: "crewmate",
    occasion: "Others left new comments on a pull request the task follows.",
    step: 8,
    sample: {
      kind: "pull-comments",
      change: "PR #12",
      comments: [{ id: 1, kind: "comment", author: "nora", relation: "maintainer" }],
    },
  },
  "write-answered": {
    receiver: "first mate or crewmate",
    occasion:
      "The captain clicked a card holding a kept write or integration call, and its outcome is known.",
    step: "none",
    sample: {
      kind: "write-answered",
      ask: "ask-1",
      call: "POST /repos/nora/quizlab/issues",
      place: "GitHub",
      outcome: "answered",
      status: 201,
      answer: '{"number": 7}',
    },
  },
  "checks-settled": {
    receiver: "crewmate",
    occasion:
      "The host's check watch on a change saw its first red check, its checks finish, or the watch end.",
    step: 9,
    sample: {
      kind: "checks-settled",
      outcome: "finished",
      change: "PR #12",
      head: "abc1234def5678",
      checks: [{ name: "test", state: "success" }],
    },
  },
  "merge-card-behind": {
    receiver: "first mate or crewmate",
    occasion: "An open merge card fell behind its change, and the app took its Merge button off.",
    step: 9,
    sample: {
      kind: "merge-card-behind",
      lane: "crewmate",
      card: "card-1",
      task: { id: "task-1", title: "Add a timer to QuizLab rounds" },
      why: "pushed",
      shown: "abc1234",
      current: "def5678",
    },
  },
  "batch-sent-back": {
    receiver: "crewmate",
    occasion: "The task's change was sent back from its batch of approved changes with a reason.",
    step: "none",
    sample: {
      kind: "batch-sent-back",
      head: "abc1234",
      reason: "test failed in the batch",
      change: "PR #20",
      failed: ["test"],
      notRun: ["lint"],
    },
  },
  "approval-left-line": {
    receiver: "first mate or crewmate",
    occasion:
      "The kept merge approval of a change ended while it waited in a batch or in line, so it left the line.",
    step: "none",
    sample: {
      kind: "approval-left-line",
      lane: "crewmate",
      task: { id: "task-1", key: "QL-12", title: "Add a timer to QuizLab rounds" },
      head: "abc1234",
      place: "line",
      why: "a new commit was pushed",
      ended: "approval-1:1",
    },
  },
  "batch-clash-merged": {
    receiver: "crewmate",
    occasion:
      "A change left out of its batch for a clash, with no approval, saw the change ahead of it merge.",
    step: "none",
    sample: {
      kind: "batch-clash-merged",
      head: "abc1234",
      ahead: { task: "QL-11", title: "Store quiz scores" },
    },
  },
  "batch-trial-failed": {
    receiver: "crewmate",
    occasion: "A held batch's early run with its declared fix failed before the fix was approved.",
    step: "none",
    sample: {
      kind: "batch-trial-failed",
      head: "abc1234",
      held: "def5678",
      trial: "aaa1111",
      change: "PR #20",
      checks: ["test"],
    },
  },
  "batch-trial-not-started": {
    receiver: "crewmate",
    occasion: "A held batch's early run with its declared fix could not start.",
    step: "none",
    sample: {
      kind: "batch-trial-not-started",
      head: "abc1234",
      held: "def5678",
      reason: "the fix does not apply cleanly on the held version",
    },
  },
  "batch-repair-refused": {
    receiver: "crewmate",
    occasion:
      "A held batch's declared fix or member could not be carried by a combine or early run.",
    step: "none",
    sample: {
      kind: "batch-repair-refused",
      role: "fix",
      head: "abc1234",
      held: "def5678",
      reason: "the fix is not built on the held version",
    },
  },
  "batch-rebuild": {
    receiver: "crewmate",
    occasion:
      "The task's approved change clashes with the project's open batch, so its crewmate rebuilds it on that batch now.",
    step: "none",
    sample: {
      kind: "batch-rebuild",
      head: "abc1234",
      reason: "both change src/scores.ts",
      change: "PR #20",
      branch: "batch/quizlab-1",
      on: "def5678",
      members: [{ task: "QL-11", title: "Store quiz scores" }],
      approval: "The captain's merge approval stays kept for the rebuilt version.",
    },
  },
  "run-watch": {
    receiver: "crewmate",
    occasion: "A run the task watches saw its first failed job or ended.",
    step: 9,
    sample: {
      kind: "run-watch",
      outcome: "failed",
      runId: 101,
      name: "CI",
      jobs: [{ id: 1, name: "test", failedAt: "Run npm test" }],
    },
  },
};
