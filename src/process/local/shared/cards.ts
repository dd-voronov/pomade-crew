// What the ported text reads from upstream `src/shared/cards.ts` and `src/shared/choiceCarriedRecord.ts` that
// the ported part of them leaves out. The card's format is pomade-kit's, so the card types are its own.

import { type CardAction, cardSchema } from "pomade-kit/cards";

export { CARD_REPLY_MAX_CHARS, mergeEffectOf } from "pomade-kit/cards";
export type { Card, CardAction, CardAnswer, CardEffect, CardMessage, ChoiceCarriedRecord, RiskDeclaration } from "pomade-kit/cards";

/** Marks the line on a merge card whose Merge the app holds behind a newer version. */
export const MERGE_HELD_MARK = "data-inf-merge-held";

/** Reads one action as a card's file does. */
export const cardActionSchema = {
  safeParse(raw: unknown): { success: true; data: CardAction } | { success: false } {
    const read = cardSchema.shape.actions.safeParse([raw]);
    const [data] = read.success ? read.data : [];
    return data ? { success: true, data } : { success: false };
  },
};

/** What a write on a card did, as its receipt words it. */
export type CardMutation = {
  effect: "refused" | "unchanged" | "created" | "revised" | "reply-only";
  cardId: string;
  title?: string;
  lifecycleId?: string;
  revision?: string;
  generation?: number;
  contributor: { label: string };
  replyId?: number;
  answered?: number;
  alreadyAnswered?: { messageId: number; by: string; text: string };
  clarification?: true;
  unchanged?: string[];
  display: "available" | "held";
  responseId?: string;
  refusal?: string;
  repeated?: true;
};
