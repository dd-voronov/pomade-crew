// The index entries of the captain wakes (`captainWakes`), with made-up facts each renders from.

import type { CaptainFacts } from "../../ported/core/orchestrator/captainWakes.ts";
import type { FamilyIndex } from "../types.ts";

export const captainWakes: FamilyIndex<CaptainFacts> = {
  "validation-question-stale": {
    receiver: "crewmate",
    occasion:
      "The captain answered a crewmate's validation question whose request no longer matched, so nothing was approved.",
    step: 9,
    sample: {
      kind: "validation-question-stale",
      card: "card-1",
      reason: "The change moved to a new version after the question was asked.",
    },
  },
  "validation-gaps-decided": {
    receiver: "crewmate",
    occasion:
      "The captain answered a task's gap requests on the first mate's card, which its crewmate never saw.",
    step: 9,
    sample: {
      kind: "validation-gaps-decided",
      card: "card-2",
      accepted: ["gap-1"],
      held: ["gap-2"],
    },
  },
  "card-action-undone": {
    receiver: "first mate",
    occasion:
      "The captain pressed a card button that sets rigor or starts a review, and the app could not carry it out.",
    step: 9,
    sample: {
      kind: "card-action-undone",
      card: { id: "card-3", title: "Review the scoring change" },
      task: {
        id: "task-12",
        key: "QL-12",
        title: "Score quizzes by difficulty",
      },
      label: "Careful review",
      undone: "start-review",
      reason: "The task has no pushed version to review.",
    },
  },
  "answer-closed": {
    receiver: "first mate",
    occasion: "The captain's choice on a card closed an answer task.",
    step: 8,
    sample: {
      kind: "answer-closed",
      handoff: {
        version: 1,
        event: "answer_task_closed",
        task: {
          id: "task-14",
          key: "QL-14",
          title: "Which quiz format do players prefer?",
        },
        card: { id: "card-4", title: "Players prefer short quizzes" },
        choice: { id: "approve", label: "Build it", effect: null },
        close: { status: "done", reason: "answered", actor: "captain" },
      },
    },
  },
  "card-choice": {
    receiver: "first mate or crewmate",
    occasion:
      "The captain chose an action on a card that has no effect of its own, so the choice returns to the card's author.",
    step: 8,
    sample: {
      kind: "card-choice",
      to: "crewmate",
      card: { title: "Pick a color for the quiz timer", id: "card-5" },
      choice: { id: "blue", label: "Blue" },
    },
  },
  "card-closed": {
    receiver: "crewmate",
    occasion:
      "The captain closed a crewmate's card without choosing, or pressed Got it on its note.",
    step: 8,
    sample: {
      kind: "card-closed",
      card: { id: "card-6", title: "Leaderboard draft is ready" },
    },
  },
  "project-setup": {
    receiver: "first mate",
    occasion: "The captain answered the app's setup card for a project the first mate proposed.",
    step: "none",
    sample: {
      kind: "project-setup",
      outcome: "added",
      name: "QuizLab",
      repoId: "repo-1",
      settings: "Careful rigor, merges by the captain",
    },
  },
  "forge-sign-in": {
    receiver: "first mate",
    occasion: "A forge sign-in the captain started from a first mate card's open action finished.",
    step: "none",
    sample: {
      kind: "forge-sign-in",
      host: "git.example.com",
      name: "Example Git",
      card: { id: "card-7", title: "Sign in to add QuizLab" },
      actionLabel: "Sign in",
    },
  },
  "device-add": {
    receiver: "first mate",
    occasion: "An add of a computer by address, started from the first mate's add card, ended.",
    step: "none",
    sample: {
      kind: "device-add",
      address: "192.168.1.20",
      outcome: "added",
      name: "Nora's desktop",
      deviceId: "device-1",
      lines: ["Connected to Nora's desktop."],
    },
  },
  "terminal-step": {
    receiver: "first mate",
    occasion:
      "The captain pressed Run in Terminal on a step's card and the command did not complete the step.",
    step: "none",
    sample: {
      kind: "terminal-step",
      task: { id: "task-15", key: "QL-15" },
      card: { id: "card-8", title: "Install the quiz database" },
      computer: "Nora's laptop",
      exit: 1,
      output: "error: database already exists",
    },
  },
  "project-change": {
    receiver: "first mate",
    occasion: "The captain answered the app's project change card.",
    step: "none",
    sample: {
      kind: "project-change",
      outcome: "applied",
      title: "Move QuizLab to /Users/me/quizlab",
    },
  },
  "thread-reply": {
    receiver: "crewmate",
    occasion: "The captain replied in the thread under a crewmate's card.",
    step: 8,
    sample: {
      kind: "thread-reply",
      card: { id: "card-9", title: "Leaderboard layout", messageId: 2 },
      words: "Put the top three players in bold.",
    },
  },
  "crewmate-tab-line": {
    receiver: "crewmate",
    occasion: "The captain typed a line in the task card's Crewmate tab.",
    step: 8,
    sample: {
      kind: "crewmate-tab-line",
      words: "Use the existing quiz fixtures for the tests.",
    },
  },
  "page-unanswered": {
    receiver: "crewmate",
    occasion:
      "The captain opened a card's page in the task's browser and nothing answered at its local address.",
    step: "none",
    sample: {
      kind: "page-unanswered",
      site: "localhost:5173",
      url: "http://localhost:5173/quiz",
    },
  },
  "browser-slot-free": {
    receiver: "crewmate",
    occasion:
      "Room came free for a browser on the computer whose limit refused the crewmate's open.",
    step: "none",
    sample: { kind: "browser-slot-free" },
  },
  "browser-returned": {
    receiver: "crewmate",
    occasion: "The captain returned control of the task's browser to its crewmate.",
    step: "none",
    sample: {
      kind: "browser-returned",
      site: "localhost:5173",
      after: "check the signed-in quiz page",
    },
  },
  "answer-missing": {
    receiver: "first mate",
    occasion: "The first mate read the captain's message and nothing took effect after it.",
    step: 8,
    sample: {
      kind: "answer-missing",
      askId: "ask-1",
      excerpt: "How many quizzes did players finish last week?",
    },
  },
  "taken-back": {
    receiver: "first mate",
    occasion: "The captain took back a message the first mate had already read.",
    step: 8,
    sample: {
      kind: "taken-back",
      stage: "ended",
      askId: "ask-2",
      excerpt: "Start the quiz export task.",
      sentAt: "2026-12-01T10:00:00Z",
      caused: [
        {
          tool: "spawn_crewmate",
          task: { id: "task-16", key: "QL-16", title: "Export quizzes" },
        },
      ],
    },
  },
};
