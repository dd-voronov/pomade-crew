import { AsyncResource } from "node:async_hooks";
import type { CostLimit } from "@shared/costLimit";
import type { SummaryPoint } from "@shared/summaryPoint";

/**
 * The app's own cost limit of a task, that of a team lead with its whole crew,
 * and where long conversations summarize.
 */
export type AppLimits = { taskCost: CostLimit; leadCost: CostLimit; summaryPoint: SummaryPoint };

/**
 * A host that keeps the app's limits itself, once for all the cores it runs
 * (`HostCapabilities.limits`). This core's settings are not read for them then.
 */
export type HostLimits = {
  /** Read at each use, so a change holds from the next one. */
  now: () => AppLimits;
  /** Keeps what is given. Throws why it does not, a sentence; then nothing changed. */
  save: (limits: Partial<AppLimits>) => void;
  /** Told at the start what this core's own settings have; the host takes what it has no choice of yet. */
  had: (limits: Partial<AppLimits>) => void;
  /** Hears that they are others, by whatever hand. */
  onChange: (hear: () => void) => void;
};

/** Looks at the tasks that wait at their cost limit whenever the host's limits changed. */
export function followLimits({ limits }: { limits?: HostLimits }, look: () => void): void {
  // The host calls from outside this core: the call runs as this core's own (`OwnCore`).
  limits?.onChange(AsyncResource.bind(look));
}
