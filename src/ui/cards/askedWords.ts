// The words of a card's line on where its work came from, and of the model that wrote it.

import type { Card } from "pomade-kit/cards";

import { effortName } from "../../tasks/modelTexts";

export type CardAsked = NonNullable<Card["asked"]>;

const LEADS = { asked: "You asked", said: "You said", chose: "You chose", replied: "You replied", automation: "Run by an automation" };

/** `lead`: whose words they are; `more`: what else is known of them, for whoever unfolds the line; "" for nothing. */
export function askedWords({ kind = "asked", text, choice, card, key, through }: CardAsked): { lead: string; words: string; more: string } {
  const written = text.trim();
  const words = kind === "chose" ? [choice ?? "", written].filter((part) => part !== "").join(" · ") : written;
  const more = [card ? `On the card “${card}”` : "", through ? `Through ${through} task${through === 1 ? "" : "s"}` : ""].filter((part) => part !== "").join(" · ");
  // A message can be pictures alone.
  return { lead: kind === "from" ? `From ${key ?? "another task"}` : LEADS[kind], words: words || "A picture", more };
}

/** The levels at which nobody chose an effort. */
const NO_EFFORT: readonly string[] = ["off", "default"];

/** Which model wrote the card: its family where the head has it, and all of its name for the pointer. Undefined for a card that names none. */
export function writtenBy({ model, modelEffort }: Pick<Card, "model" | "modelEffort">): { name: string; effort: string; hint: string } | undefined {
  if (!model) return undefined;
  const whole = model.replace(/^Claude /, "");
  const effort = modelEffort === undefined || NO_EFFORT.includes(modelEffort) ? "" : effortName(modelEffort).toLowerCase();
  return { name: whole === model ? model : whole.replace(/ [\d.]+$/, ""), effort, hint: `Written by ${whole}${effort === "" ? "" : `, ${effort} effort`}` };
}
