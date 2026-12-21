import { z } from "../../local/zod.ts";

/**
 * Who answers a crewmate's decision card in a repository (docs/fleet.md,
 * "Decision cards"): `ask`, the captain, as every card has always waited;
 * `recommend`, the card still waits for the captain, its recommended answers
 * already picked so one press of its default accepts them; `choose`, the app
 * takes the card's default action and every recommended answer at once and
 * shows a note saying so. A card that carries a consent or an effect waits
 * for the captain, unpicked, in every setting (`automaticChoice`,
 * `src/core/orchestrator/automaticChoice.ts`).
 */
export const DECISION_CARDS = ["ask", "recommend", "choose"] as const;
export const decisionCardsSchema = z.enum(DECISION_CARDS);

export type DecisionCards = z.infer<typeof decisionCardsSchema>;


/** The English a model reads for each value, in a tool's answer or a wake. */
// i18n-exempt: served to a model, which reads English; a person reads DECISION_CARDS_WORDS
export const DECISION_CARDS_ENGLISH: Record<DecisionCards, string> = {
  ask: "Ask me",
  recommend: "Recommend defaults",
  choose: "Decide automatically",
};

