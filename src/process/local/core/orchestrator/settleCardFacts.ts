// Crew's stand-in for upstream `src/core/orchestrator/settleCardFacts.ts`: why a merge card no longer shows its
// task's change, as the ported refusal of its press reads it.

export type MergeBehind = {
  why: "pushed" | "other" | "earlier" | "unpushed" | "committed" | "story";
  /** The version the card showed. */
  shown?: string;
  /** The version the change is at. */
  current?: string;
};
