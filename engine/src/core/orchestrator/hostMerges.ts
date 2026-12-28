import type { RiskDeclaration } from "@shared/cards";
import type { EffectiveTaskPolicies } from "@shared/taskPolicies";

/** A merge nobody pressed: the app's own on a task that merges on its own, or the first mate's. */
export type HostMerge = {
  /** The project's folder; empty for work with none. */
  project: string;
  /** What its crewmate rated the change; absent, it rated nothing. */
  ratings?: RiskDeclaration;
  /** The captain said of this one task that it merges on its own. */
  chosen: boolean;
};

/**
 * The host's rules for merges without the captain's click. With them the merge
 * question is asked of no model, and the one merge gate (`mergeGate`) asks here
 * at every look: as the card goes up, on each run of a kept approval, and last
 * before the merge is sent.
 */
export type HostMergeRules = {
  /** Why the captain decides this merge, in words for their card and for an agent; undefined lets it be. */
  asks: (merge: HostMerge) => HostMergeRefused | undefined;
  /** The standing direction an agent names for this merge, as it says it now, or why it is no permission for it. */
  permits: (
    merge: HostMerge,
    directionId: string,
  ) => { direction: { id: string; revision: number; words: string } } | HostMergeRefused;
  /**
   * Whether the captain chose, for all work this host runs, that this merge into the project's branch needs no click
   * of theirs. Read where neither the task nor its project is set to merge on its own; `asks` still goes before it.
   */
  alone?: (merge: HostMerge) => boolean;
};
export type HostMergeRefused = { card: string; agent: string };

/** Whether the captain's own words set this task to merge, rather than its project or a direction. */
export const chosenByCaptain = (autonomy: EffectiveTaskPolicies["autonomy"] | undefined): boolean =>
  autonomy?.source === "task" && autonomy.value && !autonomy.direction;
