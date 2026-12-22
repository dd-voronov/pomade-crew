// The index entries of the turn wakes (`turnWakes`), with made-up facts each renders from.

import type { TurnFacts } from "../../ported/core/orchestrator/turnWakes.ts";
import type { FamilyIndex } from "../types.ts";

const task = { id: "QL-12", title: "Add a timer to each quiz" };

export const turnWakes: FamilyIndex<TurnFacts> = {
  "repair-returned": {
    receiver: "crewmate",
    occasion:
      "The captain's words bring a builder back after a repair conversation worked on its approved change.",
    step: 8,
    sample: {
      kind: "repair-returned",
      taskKey: "QL-12",
      transcript: "/Users/me/quizlab/.transcripts/repair-1.jsonl",
      from: "abc1234",
      to: "def5678",
    },
  },
  "possible-repetition": {
    receiver: "first mate",
    occasion:
      "A crewmate's tool returned the same result several times for the same arguments.",
    step: "none",
    sample: {
      kind: "possible-repetition",
      task,
      notice: {
        identity: "read_file:src/quiz.ts",
        toolName: "read_file",
        count: 4,
        outcome: "worked",
        first: { source: "session", callId: "call-1", at: 1_766_300_000_000 },
        latest: { source: "session", callId: "call-4", at: 1_766_300_060_000 },
      },
      usage: {
        at: 1_766_300_060_000,
        input: 12_000,
        output: 800,
        cache_read: 9_000,
        cache_write: null,
        cost: null,
      },
    },
  },
  "turn-failed": {
    receiver: "first mate",
    occasion:
      "A crewmate's turn failed with no guidance of its own for the host to retry.",
    step: 8,
    sample: {
      kind: "turn-failed",
      task,
      crewmate: "Nora",
      error: "the model request timed out",
    },
  },
  "commit-failed": {
    receiver: "first mate",
    occasion:
      "The host could not commit the personal workspace at the end of a crewmate's turn.",
    step: 8,
    sample: {
      kind: "commit-failed",
      task,
      crewmate: "Nora",
      error:
        "fatal: Unable to create '/Users/me/quizlab/.git/index.lock': File exists.",
    },
  },
  "task-failed": {
    receiver: "first mate",
    occasion: "A task's session failed and its record closed as failed.",
    step: 8,
    sample: {
      kind: "task-failed",
      task,
      error: "the session could not be reopened",
    },
  },
  "guidance-set-aside": {
    receiver: "first mate",
    occasion:
      "Guidance for a task lane spent its delivery attempts and was set aside.",
    step: 8,
    sample: {
      kind: "guidance-set-aside",
      task,
      attempts: 3,
      excerpt: "Use the shared timer component",
    },
  },
  quiet: {
    receiver: "first mate",
    occasion:
      "A crewmate's streaming turn produced no events for many minutes.",
    step: 8,
    sample: { kind: "quiet", task, crewmate: "Nora", minutes: 20 },
  },
  "long-turn": {
    receiver: "first mate",
    occasion: "A crewmate's one turn ran past the wall-clock bound.",
    step: 8,
    sample: { kind: "long-turn", task, crewmate: "Nora", hours: 2.5 },
  },
  "steer-unread": {
    receiver: "first mate",
    occasion:
      "Two quiet checks in a row found a steer handed into a crewmate's turn still unread.",
    step: 8,
    sample: {
      kind: "steer-unread",
      task,
      crewmate: "Nora",
      since: 1_766_300_000_000,
      calls: [{ tool: "run_tests", since: 1_766_299_900_000 }],
    },
  },
  "steer-queued": {
    receiver: "first mate",
    occasion:
      "A quiet check found guidance queued for a crewmate's next turn behind a running quiet turn.",
    step: 8,
    sample: {
      kind: "steer-queued",
      task,
      crewmate: "Nora",
      since: 1_766_300_000_000,
      minutes: 20,
    },
  },
  "request-limit": {
    receiver: "first mate",
    occasion:
      "The same tool's request reached the home's limit twice in a row on one task.",
    step: "none",
    sample: {
      kind: "request-limit",
      task,
      crewmate: "Nora",
      tool: "check_change",
      step: "listing the pull request's checks",
    },
  },
  "handover-failed": {
    receiver: "first mate",
    occasion:
      "The files a first mate steer handed on from another task failed to cross.",
    step: 8,
    sample: {
      kind: "handover-failed",
      task,
      from: "QL-11",
      error: "the copy was interrupted.",
      arrived: 1,
      files: 3,
    },
  },
  "turn-resumed": {
    receiver: "first mate or crewmate",
    occasion:
      "The app stopped an agent's turn part way and the agent can run again.",
    step: 8,
    sample: { kind: "turn-resumed", stopped: "quit" },
  },
  "conversation-restart": {
    receiver: "crewmate",
    occasion:
      "A new conversation replaced a task's earlier one and the crewmate comes back.",
    step: 8,
    sample: {
      kind: "conversation-restart",
      restart: { from: "session-1", changed: "context" },
      taskKey: "QL-12",
      brief: "Add a countdown timer to each quiz in QuizLab.",
      earlier: "/Users/me/quizlab/.transcripts/session-1.jsonl",
    },
  },
};
