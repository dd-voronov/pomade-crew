// The index entries of the quietLook wakes (`quietLook`), with made-up facts each renders from.

import type { QuietLookFactsKind } from "../../ported/core/orchestrator/quietLook.ts";
import type { FamilyIndex } from "../types.ts";

export const quietLookWakes: FamilyIndex<QuietLookFactsKind> = {
  "quiet-look": {
    receiver: "crewmate",
    occasion:
      "A crewmate waits on something the app times, and nothing new arrived, so the app keeps its conversation ready.",
    step: 8,
    sample: {
      kind: "quiet-look",
      wait: {
        kind: "check-back",
        waitingFor: "the quiz import to finish",
        until: 1_800_000_000_000,
      },
      dueMs: 600_000,
    },
  },
};
