// The Owner's limits of a crew in its own sessions, one choice for all groups: kept in the workspace's
// `Apps/pomade-crew/settings.json`, each under its own key. What the settings' page asks of the backend for them.

import type { EngineSummaryPoint } from "./contract.ts";

/** `read`: no parameters. `set`: one or more of `CrewLimits`. Both answer all of them. */
export const LIMIT_METHODS = { read: "limits.read", set: "limits.set" } as const;
/** Crew's event, `{}`: a limit was changed, on a page or by a Group Leader. */
export const LIMITS_CHANGED = "limits.changed";

export type CrewLimits = {
  /** The most crewmates at work at a time. */
  crewmates: number;
  /** What a crewmate's task may cost before it asks, in dollars. */
  taskCostLimit: number | "none";
  /** The same for a team lead, with everything under it. */
  leadCostLimit: number | "none";
  /** Where a long conversation is summed up. */
  summaryPoint: EngineSummaryPoint;
};
export type LimitsAnswer = CrewLimits;

export const LIMIT_DEFAULTS: CrewLimits = { crewmates: 4, taskCostLimit: 50, leadCostLimit: 50, summaryPoint: "automatic" };

export const SUMMARY_POINTS: readonly EngineSummaryPoint[] = ["automatic", 150_000, 200_000, 300_000, 400_000, 500_000, "model"];

export const isCrewmates = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
/** The most agents a file can say, and so a limit: a higher number is not kept exactly. */
export const MOST_CREWMATES = Number.MAX_SAFE_INTEGER;
/** Whole dollars and cents, above 0. */
export const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value === Math.round(value * 100) / 100;
export const isCostLimit = (value: unknown): value is number | "none" => value === "none" || isAmount(value);
export const isSummaryPoint = (value: unknown): value is EngineSummaryPoint => (SUMMARY_POINTS as readonly unknown[]).includes(value);

/** The number of agents somebody typed, also one over `MOST_CREWMATES`. Undefined when it is no whole number above 0. */
export function countOf(typed: string): number | undefined {
  const words = typed.trim();
  const count = /^\d+$/.test(words) ? Number(words) : 0;
  return count > 0 ? count : undefined;
}

/** The amount somebody typed: `75`, `12.50`, `12,5` or `1,000`. Undefined when it is none. */
export function amountOf(typed: string): number | undefined {
  const words = typed.trim().replace(/^\$\s*/, "");
  const isGrouped = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(words);
  const plain = isGrouped ? words.replaceAll(",", "") : words.replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(plain)) return undefined;
  const amount = Number(plain);
  return isAmount(amount) ? amount : undefined;
}

/** `75`, `12.50` */
export const amountText = (amount: number): string => (Number.isInteger(amount) ? String(amount) : amount.toFixed(2));
