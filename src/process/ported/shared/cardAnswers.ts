/**
 * The answer a card's one field rides a footer click as (INF-680; the
 * field and its Chat button, INF-924): the words the captain wrote under
 * the card before he clicked a choice, marked written in. An author may not
 * name a control of its own this (`cardLint`).
 */
export const ANYTHING_ELSE_ANSWER = "anything_else";
import type { CardAnswer as KitCardAnswer } from "../../local/shared/cards.ts";
export type CardAnswer = KitCardAnswer;
/**
 * The answers with the card's field's words joined as one more answer, the
 * captain's own and so changed; words of only whitespace add nothing. A
 * body control of the same name gives way to the field.
 */
export function withAnythingElse(answers: readonly CardAnswer[], words: string): CardAnswer[] {
  const rest = answers.filter((answer) => answer.name !== ANYTHING_ELSE_ANSWER);
  const written = words.trim();
  return written
    ? [...rest, { name: ANYTHING_ELSE_ANSWER, values: [], changed: true, written }]
    : rest;
}

export function anythingElseOf(answers: readonly CardAnswer[] | undefined): string | undefined {
  return answers?.find((answer) => answer.name === ANYTHING_ELSE_ANSWER)?.written;
}

