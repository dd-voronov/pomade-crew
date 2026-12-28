// The card Crew puts up when a crewmate in a terminal has spent its task's limit, and the amounts on it. Node only: the
// ported text reads Node's modules.

import type { EmitCardParams } from "pomade-kit/cards";

import { escapeCardText } from "../process/ported/core/orchestrator/cardText.ts";

/** What a task may spend, in dollars at the models' listed prices; `none` never asks. */
export type CostLimit = number | "none";
export const COST_LIMIT = 50;

/** The buttons, which no agent's card may have. */
export const COST_BUTTONS = { more: "crew-cost-more", none: "crew-cost-none", stop: "crew-cost-stop" } as const;
export const isCostButton = (id: string): boolean => (Object.values(COST_BUTTONS) as string[]).includes(id);

/** `$50`, `$51.37`. */
export const dollars = (amount: number): string => `$${amount.toFixed(2).replace(/\.00$/, "")}`;

/** The limit raised by `step` as often as it takes to leave room above what is spent, so the amount stays a round one. */
export function raisedLimit(limit: number, step: number, spent: number): number {
  let next = limit + step;
  while (next <= spent) next += step;
  return next;
}

export type CostFacts = { title: string; spent: number; limit: number; step: number };

export function costCard({ title, spent, limit, step }: CostFacts): Required<Pick<EmitCardParams, "title" | "body" | "actions">> {
  return {
    title: `${title} passed its ${dollars(limit)} limit`,
    body: [
      `<p>This task has spent about ${escapeCardText(dollars(spent))}, past its limit of ${dollars(limit)}. Crew stopped its crewmate after the turn that passed it, and nothing more is spent until you answer.</p>`,
      `<p>Allow ${dollars(step)} more lets it go on until ${dollars(raisedLimit(limit, step, spent))}. No limit for this task lets it finish without asking again. Stop here leaves it stopped with its work kept.</p>`,
      "<p>The amount is an estimate at the models' listed prices, not your bill. It is known when a turn ends, so a task can pass its limit by up to one turn.</p>",
    ].join(""),
    actions: [
      { id: COST_BUTTONS.more, label: `Allow ${dollars(step)} more`, default: true },
      { id: COST_BUTTONS.none, label: "No limit for this task" },
      { id: COST_BUTTONS.stop, label: "Stop here" },
    ],
  };
}

export const COST_REFUSALS = {
  button: "Card refused: that button is Crew's own, on the card it puts up when a task has spent its limit. Nothing was shown.",
  notCrews: "Crew did not put up this card, so its button does nothing.",
  changed: "This card is not as Crew put it up, so its button does nothing.",
} as const;

export const notSentOn = (reason: string): string => `Your choice holds, but the crewmate did not go on. ${reason}`;
