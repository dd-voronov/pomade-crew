// Crew's stand-in for upstream `src/shared/cardQuestions.ts`, which the ported live voice prompt
// reads only for the shape of one question of a card. Upstream's module also reads a card's body
// into these questions: mechanism, which Crew's card does not need here.

/** One option a question offers: the value its answer sends, the words beside it, and whether the card recommends it. */
export type QuestionOption = {
  value: string;
  label: string;
  recommended: boolean;
};

/** One question of a card, as someone answering it without the screen reads it. */
export type QuestionForm = {
  name: string;
  kind: string;
  label: string;
  options: QuestionOption[];
  required: boolean;
  writeIn: boolean;
  opening: QuestionOption[];
};
