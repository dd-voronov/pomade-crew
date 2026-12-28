// The choices of the settings' limits, by what is saved: a value the lists don't offer stands in its place among them.

import { amountText, type CrewLimits, SUMMARY_POINTS } from "../../engine/limits";

type Choice = readonly [id: string, name: string];

const AMOUNTS = [10, 25, 50, 100, 200];
/** The points on the list; the engine knows more. */
const POINTS: readonly CrewLimits["summaryPoint"][] = ["automatic", 400_000, 500_000, "model"];

/** The Owner writes the amount beside the list. */
export const OWN_AMOUNT = "own";
export const COST_CHOICES: readonly Choice[] = [...AMOUNTS.map((amount): Choice => [String(amount), `$${amount}`]), ["none", "No limit"], [OWN_AMOUNT, "Own amount"]];
/** Where a saved cost limit stands on that list. */
export const costChoice = (saved: CrewLimits["taskCostLimit"]): string => (saved === "none" || AMOUNTS.includes(saved) ? String(saved) : OWN_AMOUNT);
export const costWords = (saved: CrewLimits["taskCostLimit"]): string => (saved === "none" ? "No limit" : `$${amountText(saved)}`);

const pointName = (point: CrewLimits["summaryPoint"]): string =>
  point === "automatic" ? "Automatic, at 300,000 tokens" : point === "model" ? "At each model’s own limit" : `At ${point.toLocaleString("en-US")} tokens`;
export const summaryChoices = (saved: CrewLimits["summaryPoint"]): Choice[] => SUMMARY_POINTS.filter((point) => POINTS.includes(point) || point === saved).map((point) => [String(point), pointName(point)]);
export const summaryPointOf = (id: string): CrewLimits["summaryPoint"] | undefined => SUMMARY_POINTS.find((point) => String(point) === id);
