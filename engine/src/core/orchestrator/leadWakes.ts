/**
 * What a team lead hears of its crew beside their reports: a card of theirs
 * that waits for it, what the captain or the first mate said to one of them,
 * and the captain's own pause or stop.
 *
 * The wake envelope, `renderWake` and `WAKE_WORDS`, the map of every
 * kind's words, are in `wakes.ts`.
 */

import { LEAD_TOOLS } from "../axi/leadTools";
import type { CaptainHeld } from "../restartHold";
import type { KindWords, WakeKeyedTask } from "./wakes";

export type LeadFacts =
  | {
      /** A crewmate of a team lead put up a card, which the captain doesn't see: a question with its choices, or a note with none. */
      kind: "crew-card";
      task: WakeKeyedTask;
      card: string;
      title: string;
      text: string;
      choices: { id: string; label: string }[];
    }
  | {
      /** The captain said something to a crewmate of a team lead, which has it already. */
      kind: "owner-wrote";
      crewmate: string;
      /** Their words as they wrote them; empty, they chose and wrote nothing. */
      text: string;
      /** The crewmate's card they answered. */
      card?: string;
      chose?: string;
    }
  | {
      /** The captain stopped a crewmate of a team lead: held, until they let it go on, or in this one turn. */
      kind: "owner-stopped";
      crewmate: string;
      held?: CaptainHeld;
    }
  | {
      /** The first mate wrote to a crewmate of a team lead. */
      kind: "first-mate-wrote";
      crewmate: string;
      text: string;
    }
  | {
      /** The captain paused or stopped a team lead, and its whole crew with it. */
      kind: "lead-halted";
      as: CaptainHeld;
    };

function crewCardWords(facts: Extract<LeadFacts, { kind: "crew-card" }>): string {
  const asks = facts.choices.length > 0;
  // i18n-exempt: served to a team lead's model
  return [
    `[fm-op] ${facts.task.key} "${facts.task.title}" ${asks ? "asks you" : "shows you something"} on card ${facts.card}: ${facts.title}`,
    ...(facts.text ? [facts.text] : []),
    ...(asks
      ? [`Its choices:\n${facts.choices.map(({ id, label }) => `- ${id}: ${label}`).join("\n")}`]
      : []),
    asks
      ? `The captain doesn't see this card. Answer it with ${LEAD_TOOLS.answerCard}. When only the captain can decide it, pass it on with ${LEAD_TOOLS.raiseCard}.`
      : `The captain doesn't see this card, and it waits for nothing. ${LEAD_TOOLS.raiseCard} passes it on when the captain must read it.`,
  ].join("\n\n");
}

function ownerWroteWords(facts: Extract<LeadFacts, { kind: "owner-wrote" }>): string {
  // i18n-exempt: served to a team lead's model
  const did = facts.chose
    ? `chose "${facts.chose}" on its card "${facts.card}"`
    : `wrote to it${facts.card ? ` under its card "${facts.card}"` : ""}`;
  // i18n-exempt: served to a team lead's model
  return [
    `[fm-op] The captain ${did}, and ${facts.crewmate} has it already${facts.text ? ". Their words:" : "."}`,
    ...(facts.text ? [facts.text] : []),
    "What the captain said stands. Change your plan where it needs it, and don't answer in the crewmate's place.",
  ].join("\n\n");
}

export const LEAD_WAKE_WORDS: KindWords<LeadFacts> = {
  "crew-card": crewCardWords,
  "owner-wrote": ownerWroteWords,
  "owner-stopped": (facts) =>
    // i18n-exempt: served to a team lead's model
    facts.held
      ? `[fm-op] The captain ${facts.held} ${facts.crewmate}. It works again when the captain lets it go on, and what you write to it waits until then. Go on with what doesn't need it.`
      : `[fm-op] The captain stopped ${facts.crewmate} in the middle of its turn. It keeps what it knows. Don't set it to the same work again until you know why; ask the captain on a card when your own work needs it.`,
  "first-mate-wrote": (facts) =>
    // i18n-exempt: served to a team lead's model
    `[fm-op] The first mate wrote to ${facts.crewmate}, which has it already:\n\n${facts.text}\n\nChange your plan where it needs it.`,
  "lead-halted": (facts) =>
    // i18n-exempt: served to a team lead's model
    `The captain ${facts.as} you and your whole crew${facts.as === "paused" ? ", each after the step it was on" : ", each in the middle of its turn"}. All of you waited for the captain's word, and you have it now: what they write to you comes first, and without a word of theirs you go on as before. A crewmate the captain ${facts.as === "paused" ? "paused" : "paused or stopped"} by itself still waits for them; ${LEAD_TOOLS.crew} shows which.`,
};
