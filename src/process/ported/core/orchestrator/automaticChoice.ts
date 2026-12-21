import { DECISION_CARDS_ENGLISH, type DecisionCards } from "@shared/decisionCards";

// i18n-exempt: served to the crewmate, never shown to a person
const BRIEF_RECOMMEND =
  "When a decision card of yours reaches the user, it still waits for their press, with its recommended answers already picked, so mark data-inf-recommended only on what you would act on.";
// i18n-exempt: served to the crewmate, never shown to a person
const BRIEF_CHOOSE =
  "When a decision card of yours reaches the user, the app takes its default action and every recommended answer at once, as the app's choice, never the user's, and you hear it as a card choice.";

/**
 * The brief's line for a task whose cards the app may choose on, in the
 * served English a crewmate reads (an app change for every crew; contract
 * revision `decision-cards-setting.md`).
 */
export function decisionCardsBriefLine(value: DecisionCards, source: "task" | "project"): string {
  // i18n-exempt: served to the crewmate, never shown to a person
  const from = source === "task" ? "this task's own setting" : "its project's setting";
  const what = value === "recommend" ? BRIEF_RECOMMEND : BRIEF_CHOOSE;
  // i18n-exempt: served to the crewmate, never shown to a person
  return `Decision cards: ${DECISION_CARDS_ENGLISH[value]} (${from}). ${what} A card that carries a consent or an effect still waits for the user, unpicked: mark the user's own yes with allows, and give a required question you cannot recommend no recommendation, so it waits.`;
}

