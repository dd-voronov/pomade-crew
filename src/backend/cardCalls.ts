// What an agent's `close`, `reply` and `revise-action` of `pomade-crew-card` do. The checks and the words are
// Infinitary's (upstream `src/core/orchestrator/cardService.ts` `close` and `cardThreads.ts`
// `replyFromCrewmate`), but for a card of another agent's: in Crew a card is its author's alone.

import { CARD_REPLY_MAX_CHARS, cardPaths, type CardPlace, type CardWriter, namedCardId, type SavedCard } from "pomade-kit/cards";

import type { CardCallAnswer } from "../cards/api.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { notThereText } from "../cards/notThereText.ts";
import { CLOSE_CALL, REPLY_CALL, REVISE_ACTION_CALL } from "../cards/cardCall.ts";
import { appTool, withAppToolWords } from "../process/ported/core/axi/appToolWords.ts";
import { cardMutationText } from "../process/ported/core/orchestrator/cardMutationText.ts";
import { PORTED_WORDS as CLOSE } from "../process/ported/core/orchestrator/cardService.ts";
import { PORTED_WORDS as REPLY } from "../process/ported/core/orchestrator/cardThreads.ts";
import { PORTED_WORDS as DELIVERIES } from "../process/ported/core/tasks/taskDeliveries.ts";
import { unknownCloseCardRefusal } from "../process/ported/shared/refusalList.ts";
import type { ToolCall } from "../tasks/portedTool.ts";
import { type CardStore, keepLinks, notYours, placeOfCard, waitingMessage } from "./emitCard.ts";
import type { FoundNames } from "./fileLinks.ts";

/** The Group Leader's cards start so; Crew's agents have none. */
const GROUP_LEADER_PREFIX = "card-fm-";

/** Who calls: the writer its cards name, and the folder of a new one. */
export type CardCaller = { writer: CardWriter & { scope: string }; owner: CardPlace["owner"] };

/** `found`: the files that the names in a `reply` mean. */
export type CardCalls = Record<"close" | "reply" | "reviseAction", (caller: CardCaller, params: unknown, found?: FoundNames) => CardCallAnswer>;

export type CardCallsOptions = {
  store: CardStore;
  /** A card is not what it was. */
  changed: (place: CardPlace) => void;
  /** An agent took its card back. */
  closed: (place: CardPlace, saved: SavedCard) => void;
  now: () => number;
};

/** Why a call changes nothing, in words for the agent that made it. */
class Refused extends Error {}
const refuse = (words: string): never => {
  throw new Refused(words);
};

export function cardCalls({ store, changed, closed, now }: CardCallsOptions): CardCalls {
  const found = ({ writer, owner }: CardCaller, id: string): { place: CardPlace; saved: SavedCard } | undefined => {
    const own = namedCardId(id, writer);
    const place = placeOfCard(store, id, owner) ?? (own === undefined ? undefined : placeOfCard(store, own, owner));
    const read = place && store.files.read(place);
    if (!place || !read || read.status === "missing") return undefined;
    return read.status === "ok" ? { place, saved: read.saved } : refuse(`Nothing changed on card ${place.cardId}: its file cannot be read.`);
  };
  const isOwn = ({ writer }: CardCaller, { cardId }: CardPlace): boolean => cardId.startsWith(`card-${writer.scope}-`);

  const close = (caller: CardCaller, params: { card_id: string; reason?: string }): string => {
    const id = params.card_id.trim();
    if (id === "") refuse(CLOSE.closeNeedsCardId());
    const card = found(caller, id);
    if (!card) {
      const prefix = `card-${caller.writer.scope}-`;
      const own = store.index.list({ owner: caller.owner, state: "open" }).cards.flatMap(({ cardId }) => (cardId.startsWith(prefix) ? [{ id: cardId, taskId: caller.writer.scope }] : []));
      return refuse(unknownCloseCardRefusal(id, { kind: "crewmate", taskId: caller.writer.scope }, own, GROUP_LEADER_PREFIX, appTool("tasks")));
    }
    const { place, saved } = card;
    if (saved.state !== "open") refuse(CLOSE.closeAlreadyClosed({ id: place.cardId }));
    if (!isOwn(caller, place)) refuse(CLOSE.closeNotOwn({ id: place.cardId }));
    const taken = store.files.withdraw(place, params.reason?.trim() ?? "", now());
    if (!taken.ok) refuse(`Nothing changed on card ${place.cardId}: ${taken.message}`);
    store.index.follow(cardPaths(place).card);
    closed(place, saved);
    changed(place);
    return CLOSE.closed({ card: saved.card, id: place.cardId, decision: CLOSE.closeUnchosen({ card: saved.card }), kept: false });
  };

  const reply = (caller: CardCaller, params: { card_id: string; text: string; interim?: boolean; answers_message?: number }, names?: FoundNames): string => {
    const id = params.card_id.trim();
    if (id === "") refuse(REPLY.replyNeedsCardId());
    const { place, saved } = found(caller, id) ?? refuse(REPLY.replyUnknownCard({ id }));
    const { title } = saved.card;
    const { cardId } = place;
    if (!isOwn(caller, place)) refuse(notYours(cardId, caller.writer));
    const unchanged = (refusal: string): never => refuse(cardMutationText({ effect: "refused", cardId, title, contributor: { label: caller.writer.meta ?? "" }, display: "available", refusal }));
    const text = params.text.trim();
    if (text === "") unchanged(REPLY.replyNeedsWords());
    if (text.length > CARD_REPLY_MAX_CHARS) unchanged(REPLY.replyTooLong());
    const named = params.answers_message;
    const thread = store.files.thread(place);
    if (named !== undefined && !thread.some((entry) => entry.kind === "message" && entry.line === named && entry.message.who === "captain")) unchanged(REPLY.replyNotCaptainMessage({ named }));
    // One line saying what the agent does meanwhile answers nothing.
    const answers = params.interim ? undefined : named;
    const added = store.files.addMessage(place, { who: caller.writer.role, text, at: now(), ...(answers !== undefined ? { answersMessage: answers } : {}) });
    if (!added.ok) return unchanged(added.message);
    keepLinks(store, place, saved, names);
    changed(place);
    const note = names && names.notThere.length > 0 ? ` ${notThereText(names.notThere)}` : "";
    const waits = waitingMessage(store.files.thread(place));
    const question = waits === undefined ? undefined : { id: waits };
    if (params.interim && question) return REPLY.replyPosted({ card: { title }, id: cardId, question, held: "" }) + note;
    return `${REPLY.replied({ card: { title }, id: cardId })}${REPLY.replyAnswers({ mutation: { answered: answers }, question })}${note}`;
  };

  // Crew files no required action as a task of its own, so none is there to correct.
  const reviseAction = ({ writer }: CardCaller, { action }: { action: string }): string =>
    refuse(cardMutationText({ effect: "refused", cardId: action, contributor: { label: writer.meta ?? "" }, display: "available", refusal: DELIVERIES.noRequiredAction({ ref: action }) }));

  const answering =
    <Params>(verb: string, call: ToolCall, answer: (caller: CardCaller, params: Params, found?: FoundNames) => string) =>
    (caller: CardCaller, params: unknown, found?: FoundNames): CardCallAnswer => {
      const problem = shapeProblem(call.parameters, params);
      if (problem !== undefined) return { status: "invalid", text: `${verb} refused: ${problem}` };
      try {
        return { status: "answered", text: withAppToolWords("commands", () => answer(caller, params as Params, found)) };
      } catch (error) {
        if (error instanceof Refused) return { status: "refused", text: error.message };
        throw error;
      }
    };

  return { close: answering("close", CLOSE_CALL, close), reply: answering("reply", REPLY_CALL, reply), reviseAction: answering("revise-action", REVISE_ACTION_CALL, reviseAction) };
}

