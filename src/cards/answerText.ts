// The text Crew sends into the session of the agent that wrote a card, once the Owner answered it. The words
// are Infinitary's, from the ported process; the sentences that are Crew's own are `answerOpening` and
// `leftOutWords`. It runs on Node alone: the ported wakes read Node's modules when they load.

import { type CardAnswer, type CardAnswered, NOTE_DONE_ACTION_ID, type SavedCard } from "pomade-kit/cards";
import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";

import { CAPTAIN_WORDS, CAPTAIN_WORDS_HEAD } from "../process/ported/core/orchestrator/captainWakes.ts";
import { cardAnswerLines, REPLY_SETTINGS_HEAD } from "../process/ported/shared/cardAnswerLines.ts";
import { ANYTHING_ELSE_ANSWER, anythingElseOf, withAnythingElse } from "../process/ported/shared/cardAnswers.ts";
import { cutText } from "../process/ported/shared/textCut.ts";
import { CARD_COMMAND } from "./cardCall.ts";

/**
 * Crew's first line. An agent may be shown a long text as one that came from elsewhere, so it says at once
 * whose words these are and which card they answer; it also keeps a text from starting with "/", which an
 * agent would run as a command.
 */
export function answerOpening(cardId: string, revision: number): string {
  return `This is the captain's answer to your card ${cardId}, revision ${revision}. The captain gave it on the card, and Crew sends it to you.`;
}

type LeftOut = { answers: number; wordsCut: boolean };

/** Crew's line in a text that would be too long: what is not whole in it, and where the whole answer is. */
export function leftOutWords(cardId: string, { answers, wordsCut }: LeftOut): string {
  const what = [
    ...(answers > 0 ? [`${answers} of the captain's answers to the card's questions ${answers === 1 ? "is" : "are"} left out`] : []),
    ...(wordsCut ? ["the captain's words are cut short"] : []),
  ].join(", and ");
  return `This message would be too long whole: ${what}. Read the whole answer with ${CARD_COMMAND} show ${cardId} before you act on it.`;
}

/** The answer as the card's author reads it in Infinitary. */
function wordedAnswer({ card }: SavedCard, button: CardAnswered["button"], answers: readonly CardAnswer[], words: string): string {
  if (button.id === NOTE_DONE_ACTION_ID && card.actions.length === 0) {
    // What the captain left on a note with its button reads as a reply under a card does.
    return [
      CAPTAIN_WORDS["card-closed"]({ kind: "card-closed", card: { id: card.id, title: card.title }, read: true }, {}),
      ...(words ? [CAPTAIN_WORDS_HEAD, words] : []),
      ...(answers.length > 0 ? [REPLY_SETTINGS_HEAD, ...cardAnswerLines(answers)] : []),
    ].join("\n");
  }
  return CAPTAIN_WORDS["card-choice"](
    {
      kind: "card-choice",
      to: "crewmate",
      source: "chrome",
      card: { id: card.id, title: card.title },
      choice: { ...button, answers: withAnythingElse(answers, words) },
    },
    {},
  );
}

/** What the captain sent beside the button: their words, and their answers to the body's own questions. */
function sentWith({ words, answers }: CardAnswered): { words: string; answers: CardAnswer[] } {
  return {
    // The words are the answer's own field; one named as Infinitary names that field is the same words.
    words: (words ?? anythingElseOf(answers) ?? "").trim(),
    answers: (answers ?? []).filter(({ name }) => name !== ANYTHING_ELSE_ANSWER),
  };
}

/** The whole answer in the same words, however long, without Crew's first line: for reading a card back. */
export function answerWords(saved: SavedCard, answered: CardAnswered): string {
  const { words, answers } = sentWith(answered);
  return wordedAnswer(saved, answered.button, answers, words);
}

/**
 * The text for the agent that wrote the card: never blank, never starting with "/", at most
 * `AGENT_PROMPT_MAX` characters, the most `agentTabs.sendText` takes. When it would be longer, answers to
 * the body's questions give way first, the longest first and each whole; then the end of the captain's
 * words. The text then says so.
 */
export function answerText(saved: SavedCard, answered: CardAnswered): string {
  const { id } = saved.card;
  const { words, answers: all } = sentWith(answered);
  const textWith = (answers: readonly CardAnswer[], kept: string): string => {
    const leftOut: LeftOut = { answers: all.length - answers.length, wordsCut: kept.length < words.length };
    return [
      answerOpening(id, answered.revision),
      ...(leftOut.answers > 0 || leftOut.wordsCut ? [leftOutWords(id, leftOut)] : []),
      wordedAnswer(saved, answered.button, answers, kept),
    ].join("\n");
  };

  const longestFirst = all
    .map((answer) => ({ answer, length: cardAnswerLines([answer]).join("\n").length }))
    .sort((a, b) => b.length - a.length)
    .map(({ answer }) => answer);
  const given = new Set<CardAnswer>();
  const kept = (): CardAnswer[] => all.filter((answer) => !given.has(answer));
  let text = textWith(all, words);
  for (const answer of longestFirst) {
    if (text.length <= AGENT_PROMPT_MAX) return text;
    given.add(answer);
    text = textWith(kept(), words);
  }

  // One character may take six in the text (a control character is escaped there), so each pass cuts a sixth
  // of the excess: the words keep all there is room for.
  let length = words.length;
  while (text.length > AGENT_PROMPT_MAX && length > 0) {
    length = Math.max(0, length - Math.max(1, Math.ceil((text.length - AGENT_PROMPT_MAX) / 6)));
    text = textWith([], cutText(words, length));
  }
  // A title or a label past every limit of the card's checks, from a file edited by hand.
  return cutText(text, AGENT_PROMPT_MAX);
}
