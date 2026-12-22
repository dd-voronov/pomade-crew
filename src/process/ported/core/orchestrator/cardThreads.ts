import { CARD_REPLY_MAX_CHARS } from "../../../local/shared/cards.ts";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 264
  replyNeedsCardId: () =>
    "reply needs card_id: the id of the card whose thread you write in.",
  // upstream line 267
  replyUnknownCard: ({ id }: { id: string }) =>
      `Unknown card "${id}". Read the card's id again; a reply names a card on the record.`,
  // upstream line 312
  replyPosted: ({ card, id, question, held }: { card: { title: string }; id: string; question: { id: number }; held: string }) =>
      `Posted in the thread on "${card.title}" (${id}); the captain's message ${question.id} still waits for your answer when the work is done, in a line naming it in answers_message.${held}`,
  // upstream line 314
  replied: ({ card, id }: { card: { title: string }; id: string }) =>
    `Replied in the thread on "${card.title}" (${id}).`,
  // upstream line 345
  replyAnswers: ({ mutation, question }: { mutation: { answered: number | undefined }; question: { id: number } | undefined }) =>
      mutation.answered !== undefined
        ? ` It answers the captain's message ${mutation.answered}.`
        : question
          ? ` The captain's message ${question.id} still waits: a line answers it only by naming it in answers_message.`
          : "",
  // upstream line 1031
  replyNeedsWords: () =>
    "a reply needs some words.",
  // upstream line 1034
  replyTooLong: () =>
        `a reply is at most ${CARD_REPLY_MAX_CHARS} characters; say it shorter, or revise the card.`,
  // upstream line 1278
  replyNotCaptainMessage: ({ named }: { named: number }) =>
        `message ${named} is not a captain message on this card; read the card and name the captain message you answer.`,
};
