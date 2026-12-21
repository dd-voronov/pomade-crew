// The index entries of the words a crewmate's brief carries that upstream's brief assembly
// (`CrewBrief`) writes inline: each a function of what it reads (docs/ARCHITECTURE.md, "Lifted
// words"), rendered with made-up inputs. The brief's other parts are worded where they are declared.

import { PORTED_WORDS as CREW_BRIEF } from "../ported/core/orchestrator/crewBrief.ts";
import type { WordEntry } from "./types.ts";

const BRIEF = "core/orchestrator/crewBrief.ts";

export const CREW_BRIEF_ENTRIES: readonly WordEntry[] = [
  {
    name: "PORTED_WORDS.currentPoliciesLine",
    module: BRIEF,
    receiver: "crewmate",
    occasion: "A crewmate's brief names the task's current delivery, autonomy and rigor policies.",
    step: 4,
    render: () =>
      CREW_BRIEF.currentPoliciesLine({
        policies: {
          delivery: { value: "direct-pr", source: "project" },
          autonomy: { value: false, source: "project" },
          rigor: { value: "standard", source: "project", requested: "standard" },
          revision: 1,
        },
      }),
  },
  {
    name: "PORTED_WORDS.savedRemoteLine",
    module: BRIEF,
    receiver: "crewmate",
    occasion: "A crewmate's change goes out through a Git remote saved on its own branch.",
    step: 4,
    render: () => CREW_BRIEF.savedRemoteLine(),
  },
  {
    name: "PORTED_WORDS.changeKindWords",
    module: BRIEF,
    receiver: "crewmate",
    occasion: "A crewmate's brief names the code of a task it builds on that lives in another repository.",
    step: 4,
    render: () => [
      CREW_BRIEF.changeKindWords({ delivery: { prNumber: 12 } }),
      CREW_BRIEF.changeKindWords({ delivery: undefined }),
    ],
  },
];
