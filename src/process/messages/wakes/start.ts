// The index entries of the start wakes (`startWakes`), with made-up facts each renders from.

import type { StartFacts } from "../../ported/core/orchestrator/startWakes.ts";
import type { FamilyIndex } from "../types.ts";

export const startWakes: FamilyIndex<StartFacts> = {
  "program-bound": {
    receiver: "first mate or crewmate",
    occasion:
      "A program's next task() call reached the bound proposed for it and is held.",
    step: "none",
    sample: {
      kind: "program-bound",
      task: { id: "card-1", title: "Translate the quiz bank" },
      key: "QL-12",
      bound: 10,
      calls: 10,
    },
  },
  "program-ended": {
    receiver: "first mate",
    occasion: "A program's script finished or stopped.",
    step: "none",
    sample: {
      kind: "program-ended",
      task: { id: "card-1", title: "Translate the quiz bank" },
      key: "QL-12",
      parts: 4,
      result: { translated: 120 },
      branch: "QL-15",
    },
  },
  "queued-started": {
    receiver: "first mate",
    occasion:
      "A queued task started on another model than the one named, or with no model recorded.",
    step: 4,
    sample: {
      kind: "queued-started",
      task: { id: "card-2", title: "Add a scoreboard to QuizLab" },
      model: { named: "model-a", took: "model-b" },
    },
  },
  "captain-hold-ended": {
    receiver: "first mate",
    occasion:
      "The captain's stop on a task held behind other work ended once that work closed.",
    step: 8,
    sample: {
      kind: "captain-hold-ended",
      task: { id: "card-3", key: "QL-13", title: "Ship the scoreboard" },
      behind: [
        {
          id: "card-2",
          key: "QL-12",
          title: "Add a scoreboard",
          closed: "done",
        },
      ],
    },
  },
  "queued-start-failed": {
    receiver: "first mate",
    occasion: "A queued task's start failed.",
    step: 4,
    sample: {
      kind: "queued-start-failed",
      task: { id: "card-2", title: "Add a scoreboard to QuizLab" },
      error: "the worktree at /Users/me/quizlab could not be created",
    },
  },
  "spent-start": {
    receiver: "first mate",
    occasion:
      "A spent model allowance on one computer stopped tasks from starting.",
    step: "none",
    sample: {
      kind: "spent-start",
      at: 1_766_300_000_000,
      who: "Nora's laptop",
      providers: "Provider A",
      level: "hard",
      room: ["model-b"],
      tasks: [{ id: "card-2", key: "QL-12", title: "Add a scoreboard" }],
    },
  },
  "asked-start-waits": {
    receiver: "first mate",
    occasion:
      "A start the first mate asked for ended in a wait its task's tile does not name.",
    step: 4,
    sample: {
      kind: "asked-start-waits",
      task: { id: "card-2", title: "Add a scoreboard to QuizLab" },
      words: "It waits for a free slot on Nora's laptop.",
    },
  },
  "captain-start": {
    receiver: "first mate",
    occasion: "The captain pressed Start on a task or queued it.",
    step: 4,
    sample: {
      kind: "captain-start",
      task: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      move: "start",
      at: 1_766_300_000_000,
    },
  },
  "ready-start": {
    receiver: "first mate",
    occasion: "A queued task became ready to start for the first time.",
    step: 4,
    sample: {
      kind: "ready-start",
      task: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      at: 1_766_300_000_000,
    },
  },
  "firstmate-task-handed": {
    receiver: "first mate",
    occasion:
      "A task assigned to the first mate was started by the captain or became ready.",
    step: 4,
    sample: {
      kind: "firstmate-task-handed",
      task: { id: "card-4", key: "QL-14", title: "Write the release note" },
      goal: "Write a short release note for the scoreboard.",
      by: "captain",
    },
  },
  "build-row-filed": {
    receiver: "first mate",
    occasion: "The captain's pick filed a task from a data reader's offer row.",
    step: "none",
    sample: {
      kind: "build-row-filed",
      task: { id: "card-5", key: "QL-15" },
      reader: { id: "card-6", key: "QL-16" },
      issue: 42,
      url: "https://example.com/quizlab/issues/42",
      offer: "offer-1",
      choice: "choice-1",
      start: true,
    },
  },
  "event-watch-gone": {
    receiver: "first mate",
    occasion:
      "An unstarted part waits for an outside event whose watching rule is gone.",
    step: "none",
    sample: {
      kind: "event-watch-gone",
      task: { id: "card-7", key: "QL-17", title: "Deploy the scoreboard" },
      waitsFor: "the release is published",
      watched: { integration: "tracker", event: "release-published" },
    },
  },
  "steps-moment-unsaid": {
    receiver: "first mate",
    occasion:
      "A computer with an older Crew handed in a card whose steps name no moment.",
    step: "none",
    sample: {
      kind: "steps-moment-unsaid",
      task: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      card: "card-8",
      steps: ["announce-release"],
    },
  },
  "moments-unsaid": {
    receiver: "first mate",
    occasion:
      "After the update that asks for moments, older steps and tasks still name none.",
    step: "none",
    sample: {
      kind: "moments-unsaid",
      steps: [{ id: "card-9", key: "QL-19", title: "Announce the release" }],
      tasks: [{ id: "card-10", key: "QL-20", title: "Post to the changelog" }],
      kept: [],
    },
  },
  "dead-gate": {
    receiver: "first mate",
    occasion: "A queued task waits on a task that closed without finishing.",
    step: 8,
    sample: {
      kind: "dead-gate",
      task: { id: "card-3", key: "QL-13", title: "Ship the scoreboard" },
      blocker: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      edgeGeneration: "1",
      closed: "dropped",
    },
  },
  "nothing-merged": {
    receiver: "first mate",
    occasion:
      "Queued side-effect work's every wait closed done with nothing merged.",
    step: "none",
    sample: {
      kind: "nothing-merged",
      task: { id: "card-10", key: "QL-20", title: "Post to the changelog" },
      moment: "merge",
      waits: [
        {
          id: "card-2",
          key: "QL-12",
          title: "Add a scoreboard",
          closed: "done",
        },
      ],
    },
  },
  "tag-projects": {
    receiver: "first mate",
    occasion:
      "Tag-moment side-effect work waits on work merged in more than one project.",
    step: "none",
    sample: {
      kind: "tag-projects",
      task: { id: "card-10", key: "QL-20", title: "Post to the changelog" },
      projects: [
        {
          project: "QuizLab",
          merged: [{ id: "card-2", key: "QL-12", title: "Add a scoreboard" }],
        },
        {
          project: "QuizSite",
          merged: [
            { id: "card-11", key: "QS-3", title: "Show the scoreboard" },
          ],
        },
      ],
    },
  },
  "plan-unfiled": {
    receiver: "first mate",
    occasion:
      "An approved plan's declared parts were never filed once its turn ended.",
    step: "none",
    sample: {
      kind: "plan-unfiled",
      task: { id: "card-12", key: "QL-21", title: "Plan the scoreboard" },
      parts: ["Add a scoreboard", "Show the scoreboard"],
      steps: [],
    },
  },
  "plan-parts-wait": {
    receiver: "first mate",
    occasion:
      "Queued work waits on an answered plan whose declared parts took no wait.",
    step: "none",
    sample: {
      kind: "plan-parts-wait",
      task: { id: "card-3", key: "QL-13", title: "Ship the scoreboard" },
      plans: [
        {
          id: "card-12",
          key: "QL-21",
          title: "Plan the scoreboard",
          filed: false,
          parts: ["Add a scoreboard"],
        },
      ],
    },
  },
  "reasoning-wait": {
    receiver: "first mate",
    occasion: "A task needs a reasoning class no model can serve now.",
    step: 4,
    sample: {
      kind: "reasoning-wait",
      task: { id: "card-2", title: "Add a scoreboard to QuizLab" },
      requested: "hard",
      served: "normal",
    },
  },
  "system-wait": {
    receiver: "first mate",
    occasion: "An Automatic start waits for a system no computer runs.",
    step: "none",
    sample: {
      kind: "system-wait",
      task: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      required: ["windows"],
      computers: [{ name: "Nora's laptop", system: "macos" }],
    },
  },
  "named-model-wait": {
    receiver: "first mate",
    occasion:
      "An Automatic start waits for the named model, which no computer serves now.",
    step: 4,
    sample: {
      kind: "named-model-wait",
      task: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      model: "model-a",
    },
  },
  "computer-left-out": {
    receiver: "first mate",
    occasion:
      "Automatic left an added computer out of a project's tasks for a lasting reason.",
    step: "none",
    sample: {
      kind: "computer-left-out",
      task: { id: "card-2", key: "QL-12", title: "Add a scoreboard" },
      project: { id: "project-1", name: "QuizLab" },
      computer: { name: "Nora's desktop", system: "linux", chip: "x64" },
      took: "Nora's laptop",
      reasons: [{ kind: "programs", missing: ["node"] }],
    },
  },
};
