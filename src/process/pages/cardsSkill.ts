// The skill that teaches an ordinary agent to write a card, `app/skills/pomade-crew-cards/SKILL.md`:
// Crew's own part, in `cards-skill.template.md`, with the ported card contract in its slots, in the
// words of the command. No sentence of the contract is written here or in the template.

import { readFileSync } from "node:fs";

import {
  CARD_AUTHORING,
  CARD_PARAMS,
  cardReply,
  crewCardActionsDescription,
  crewmateEmitCardDescription,
  CREWMATE_HANDOFF,
} from "../ported/core/prompts/cardContract.ts";
import { namingTheCommand } from "../../cards/cardCall.ts";
import { type Page, verbatim } from "./markdown.ts";

export const CARDS_SKILL_PATH = "app/skills/pomade-crew-cards/SKILL.md";

/** The flags most cards need, each with the contract's words on it. */
const FLAGS: readonly (readonly [flag: string, words: string])[] = [
  ["--id", CARD_PARAMS.id],
  ["--actions-json", crewCardActionsDescription("commands")],
  ["--asking", CARD_PARAMS.asking],
  ["--answering", CARD_PARAMS.answering],
  ["--reply", CARD_PARAMS.reply],
  ["--width", CARD_PARAMS.width],
];

/** What fills each slot of the template. */
export function skillSlots(): Readonly<Record<string, string>> {
  const rules = (text: string): string => verbatim(namingTheCommand(text));
  return {
    flags: rules(FLAGS.map(([flag, words]) => `${flag}: ${words}`).join("\n")),
    mechanics: rules(crewmateEmitCardDescription("commands")),
    authoring: rules(CARD_AUTHORING),
    reply: rules(cardReply("commands")),
    handoff: rules(CREWMATE_HANDOFF),
  };
}

/** The skill as the code builds it. */
export function cardsSkill(): Page {
  const template = readFileSync(new URL("./cards-skill.template.md", import.meta.url), "utf8");
  const slots = skillSlots();
  const filled = new Set<string>();
  const text = template.replace(/\{\{(\w+)\}\}/g, (_slot, name: string) => {
    const words = slots[name];
    if (words === undefined) throw new Error(`the skill's template has a slot nothing fills: ${name}`);
    filled.add(name);
    return words;
  });
  const missing = Object.keys(slots).filter((name) => !filled.has(name));
  if (missing.length > 0) throw new Error(`the skill's template has no slot for: ${missing.join(", ")}`);
  return { path: CARDS_SKILL_PATH, text };
}
