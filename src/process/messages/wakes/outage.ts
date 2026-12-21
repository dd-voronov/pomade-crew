// The index entries of the outage wakes (`outageWakes`), with made-up facts each renders from.

import type { OutageFacts } from "../../ported/core/orchestrator/outageWakes.ts";
import type { FamilyIndex } from "../types.ts";

export const outageWakes: FamilyIndex<OutageFacts> = {
  "outage-failed": {
    receiver: "first mate",
    occasion:
      "A crewmate's turn failed at its provider for the first time in an outage.",
    step: 8,
    sample: {
      kind: "outage-failed",
      task: { id: "card-1", title: "Add a scoreboard to QuizLab" },
      crewmate: "Nora",
      error: "503 service unavailable",
    },
  },
  "outage-still-down": {
    receiver: "first mate",
    occasion:
      "A crewmate's turn is still failing at its provider fifteen minutes into an outage.",
    step: 8,
    sample: {
      kind: "outage-still-down",
      task: { id: "card-1", title: "Add a scoreboard to QuizLab" },
      crewmate: "Nora",
      key: "QL-12",
      since: 1_766_300_000_000,
      downMs: 900_000,
      failures: 5,
    },
  },
  "provider-stuck": {
    receiver: "first mate",
    occasion:
      "The provider refused a crewmate's request the same way several times in a row.",
    step: 8,
    sample: {
      kind: "provider-stuck",
      task: { id: "card-1", title: "Add a scoreboard to QuizLab" },
      crewmate: "Nora",
      key: "QL-12",
      error: "400 invalid request",
      since: 1_766_300_000_000,
      refusals: 3,
      moveTo: "model-b",
      provider: "Provider A",
    },
  },
  "crash-held": {
    receiver: "first mate",
    occasion:
      "The app stopped unexpectedly twice in a row under a crewmate's turn.",
    step: 8,
    sample: {
      kind: "crash-held",
      task: { id: "card-1", title: "Add a scoreboard to QuizLab" },
      crewmate: "Nora",
      key: "QL-12",
      since: 1_766_300_000_000,
      crashes: 2,
    },
  },
  "outage-recovered": {
    receiver: "first mate",
    occasion:
      "The provider answered a crewmate's turn again after two or more failures.",
    step: 8,
    sample: {
      kind: "outage-recovered",
      task: { id: "card-1", title: "Add a scoreboard to QuizLab" },
      crewmate: "Nora",
      failures: 3,
    },
  },
  "provider-cut-off": {
    receiver: "first mate",
    occasion: "A provider cut off an account, pausing the crewmates on it.",
    step: 8,
    sample: {
      kind: "provider-cut-off",
      provider: "Provider A",
      class: "signed_out",
      since: 1_766_300_000_000,
      tasks: [{ id: "card-1", title: "Add a scoreboard to QuizLab" }],
    },
  },
  "provider-back": {
    receiver: "first mate",
    occasion: "A provider's cut-off ended and the account serves again.",
    step: 8,
    sample: {
      kind: "provider-back",
      provider: "Provider A",
      since: 1_766_300_000_000,
      tasks: [{ id: "card-1", title: "Add a scoreboard to QuizLab" }],
    },
  },
};
