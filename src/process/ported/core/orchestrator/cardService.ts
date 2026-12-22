import { ENDED_STAYS } from "./endedCards";
/**
 * The card stack (the primitives review's P4 and P6, docs/card-threads.md):
 * the cards on the captain's screen and every write to them. It holds the
 * open cards in memory over `CardStore` - the one place a card goes up, is
 * revised, is resolved, takes a thread message or comes down - and pushes
 * the stack and each thread to the window after every change.
 *
 * - An agent's card goes up through `addFirstmateCard` or
 *   `emitCrewmateCard`; the host's own through `put` and the named host
 *   cards. A card with actions places the captain gate on its task, and a
 *   host decision card with no task files an operation row to gate.
 * - A card leaves on the captain's answer (`resolve`), its author's
 *   withdrawal (`close`), a duplicate stamp, or its task settling
 *   (`retireTaskCards`); a card whose question is gone comes down
 *   unanswered (`takeDown`).
 *
 * The supervisor composes it and decides WHICH card and WHEN; what a card
 * decision does - a settle, a steer, a host op - stays its routing. The
 * ladder's gate, an answer task's close and a settle card's facts come in
 * through `CardServiceHost`.
 *
 * It also owns what the STAGE shows (docs/card-threads.md "When a card
 * reaches the stage"; the captain's "ship it" of 2026-09-27): a crewmate's
 * card - new, revised or answered in its thread - reaches the stage at the
 * crewmate's close-out after its last write, and a captain reply keeps a
 * card off it while his line is the newest on the thread. Every write in
 * between lands on the record and paints the thread; `snapshot()` - the
 * stage - does not move until the author closes out.
 *
 * Its owners each keep one part over the same stack (`CardStack`): the
 * record's evidence (`CardEvidence`), a card's thread and every write on
 * someone else's card (`CardThreads`), the cards agents emit (`CardEmits`),
 * the host's own cards (`hostCards`), a settle card's facts
 * (`settleCardFacts`), what a resolution records (`CardResolutions`), a plan
 * step's card (`CardRequiredActions`) and the host facts kept in step with
 * the record (`CardFactsRefresh`).
 */

/**
 * What close_card tells an author who withdrew a decision (INF-2828): every
 * action closes its card, so an open one the author withdraws holds no
 * action the captain chose. A reply in its thread is not on that record.
 */
export const WITHDRAWN_UNCHOSEN =
  "The captain chose none of its actions: its record ends as your withdrawal.";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 928
  closeNeedsCardId: () =>
    "card_id is required.",
  // upstream line 931
  closeAlreadyClosed: ({ id }: { id: string }) =>
      `Card "${id}" is already closed.`,
  // upstream line 966
  closeNotOwn: ({ id }: { id: string }) =>
      `Crewmate cannot close card "${id}" (not emitted by this task).`,
  // upstream line 997
  closeUnchosen: ({ card }: { card: { actions: readonly unknown[] } }) =>
    card.actions.length > 0 ? ` ${WITHDRAWN_UNCHOSEN}` : "",
  // upstream line 998
  closed: ({ card, id, decision, kept }: { card: { title: string }; id: string; decision: string; kept: boolean }) =>
    `Closed card "${card.title}" (${id}).${decision}${kept ? ` ${ENDED_STAYS}` : ""}`,
};
