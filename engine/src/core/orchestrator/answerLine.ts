import type { LastTurnReply } from "@shared/lastTurn";
import { z } from "zod";
import type { InboxRow } from "../storage/inboxStore";
import { turnOriginOf } from "./turnOrigins";

/** The captain's answer on a card that began the running turn: when it came, and its button's words with what they wrote. */
export type TurnAnswer = { at: number; you: string };

/**
 * What the first mate said to the captain's answer on a card, which no
 * message of theirs has beside it (`LastTurnReply` is a message's). One is
 * kept, the last, and only while nothing was said to a newer message, so
 * whoever shows it shows the last word there is.
 */
export const answerLineSchema = z.object({
  at: z.number(),
  you: z.string(),
  text: z.string(),
  words: z.string().optional(),
});
export type AnswerLine = z.infer<typeof answerLineSchema>;

/** The captain's own choice among the rows one turn serves; the app's under Decision cards is none. */
export function answerIn(rows: readonly InboxRow[]): TurnAnswer | undefined {
  return rows
    .flatMap((row): TurnAnswer[] => {
      const { facts } = row;
      if (facts?.kind === "answer-closed" && facts.handoff.automatic) return [];
      const origin = turnOriginOf(row, () => undefined)?.origin;
      if (origin?.kind !== "chose") return [];
      const { choice, written } = origin;
      return [{ at: row.createdAt, you: written ? `${choice}: ${written}` : choice }];
    })
    .at(-1);
}

export function answerLine({ at, you }: TurnAnswer, { text, words }: LastTurnReply): AnswerLine {
  return { at, you, text, ...(words === undefined ? {} : { words }) };
}
