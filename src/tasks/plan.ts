// The plan a crewmate sends with a progress note: its whole list of steps, each time anew.

import { shapeProblem } from "../cards/callShape.ts";
import { PORTED_WORDS } from "../process/ported/shared/taskPlan.ts";
import type { PlanItem, TaskEvent } from "./api.ts";
import { PLAN_FIELD } from "./crewmateCall.ts";

const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The steps of a plan as given, or why it was refused, in Infinitary's words. */
export function readPlan(raw: unknown): { items: PlanItem[] } | { refusal: string } {
  const refused = (message: string): { refusal: string } => ({ refusal: PORTED_WORDS.planRefused({ parsed: { error: { message: `${message}.` } }, raw }) });
  const problem = shapeProblem(PLAN_FIELD, raw, "plan");
  if (problem !== undefined) return refused(problem);
  const items = (raw as PlanItem[]).map(({ label, short, state }) => ({ label: tidy(label), short: tidy(short), state }));
  if (items.length === 0) return refused("plan has no item");
  const blank = items.findIndex(({ label, short }) => label === "" || short === "");
  return blank < 0 ? { items } : refused(`plan[${blank}] has a blank label`);
}

/** A skipped step is not counted. */
export function planCounts(items: readonly PlanItem[]): { done: number; total: number; current: PlanItem | undefined } {
  const count = (state: PlanItem["state"]): number => items.filter((item) => item.state === state).length;
  return { done: count("done"), total: items.length - count("skipped"), current: items.find(({ state }) => state === "current") };
}

/** The newest plan on a task's history. */
export const planIn = (history: readonly TaskEvent[]): PlanItem[] | undefined => history.flatMap((event) => (event.kind === "progress" && event.plan ? [event.plan] : [])).at(-1);
