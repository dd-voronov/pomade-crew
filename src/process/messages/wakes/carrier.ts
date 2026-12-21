// The index entries of the carrier wakes (`wakes`): words that carry other guidance to a lane.

import type { WakeFacts } from "../../ported/core/orchestrator/wakes.ts";
import type { FamilyIndex } from "../types.ts";

type CarrierFacts = Extract<
  WakeFacts,
  {
    kind:
      | "responses-cancelled"
      | "response-request"
      | "captain-turn"
      | "attachments-kept"
      | "kept-merge-guidance"
      | "attachments-dropped";
  }
>;

const PICTURE = {
  id: "pic-1",
  kind: "image",
  name: "quiz-screen.png",
  mimeType: "image/png",
  bytes: 48_000,
  sha256: "0".repeat(64),
  file: "/Users/me/quizlab/handover/quiz-screen.png",
} as const;

export const carrierWakes: FamilyIndex<CarrierFacts> = {
  "responses-cancelled": {
    receiver: "crewmate",
    occasion: "The first mate cancelled response requests it had put to a crewmate.",
    step: 4,
    sample: {
      kind: "responses-cancelled",
      requests: ["req-1", "req-2"],
      guidance: "Drop the export question; the captain settled it.",
    },
  },
  "response-request": {
    receiver: "crewmate",
    occasion: "The first mate asked a crewmate for a response it saves as its answer.",
    step: 4,
    sample: {
      kind: "response-request",
      requestId: "req-1",
      guidance: "Which quiz types does the timer cover?",
    },
  },
  "captain-turn": {
    receiver: "first mate",
    occasion: "The captain's words reach the first mate, live or parked on its lane.",
    step: 8,
    sample: {
      kind: "captain-turn",
      words: "Nora here: add a timer to the QuizLab quizzes.",
      imagesDropped: true,
      through: "command",
      spoken: true,
    },
  },
  "attachments-kept": {
    receiver: "crewmate",
    occasion: "Guidance with pictures the message keeps copies of reaches a crewmate.",
    step: 8,
    sample: {
      kind: "attachments-kept",
      guidance: "Match the timer to this screen.",
      attachments: [PICTURE],
      pending: 1,
    },
  },
  "kept-merge-guidance": {
    receiver: "crewmate",
    occasion: "The captain steers a task whose kept merge approval stands.",
    step: 9,
    sample: {
      kind: "kept-merge-guidance",
      issuer: "captain",
      guidance: "Make the timer red in its last ten seconds.",
      mark: 2,
    },
  },
  "attachments-dropped": {
    receiver: "crewmate",
    occasion: "Guidance whose pictures an older saved copy could not keep reaches a crewmate.",
    step: 8,
    sample: {
      kind: "attachments-dropped",
      guidance: "Match the timer to the screen I sent.",
    },
  },
};
