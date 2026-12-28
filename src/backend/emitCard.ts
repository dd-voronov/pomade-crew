// Creating a card: the one way a card gets into the cards folder, whoever writes it. pomade-kit's
// `createCard` checks the call against what Crew knows; then, in one step with nothing between, its pictures
// are copied, the file is written, the writer's tab and session kept and the index entry made. A refused
// call writes nothing.

import {
  type CardFacts,
  type CardOwner,
  cardPaths,
  type CardPlace,
  type CardWriter,
  createCard,
  type EmitCardParams,
  MAX_CARD_BODY_LENGTH,
  namedCardId,
  type ResolvedCardInput,
  type SavedCard,
  type ThreadEntry,
} from "pomade-kit/cards";

import type { CardAgent } from "../cards/api.ts";
import { buttonRefusal } from "../cards/buttonRefusal.ts";
import { kitWords } from "../cards/cardCall.ts";
import { proseOfCard, wordsInProse } from "../cards/fileNames.ts";
import { cardAnswerDoneRest } from "../process/local/shared/i18n/messages.generated.ts";
import { cardMutationText } from "../process/ported/core/orchestrator/cardMutationText.ts";
import { ANSWER_DONE_LABEL } from "../process/ported/shared/cardLeave.ts";
import { withoutHeldMark } from "../process/ported/shared/mergeHeld.ts";
import { pictureBody, type PicturedBody } from "./bodyPictures.ts";
import type { CardAgents } from "./cardAgents.ts";
import type { CardFiles } from "./cardFiles.ts";
import type { CardReviews } from "./cardReviews.ts";
import type { CardIndex } from "./cardIndex.ts";
import { type FoundNames, linksOf } from "./fileLinks.ts";

export type CardStore = { files: CardFiles; index: CardIndex; agents: CardAgents; reviews: CardReviews };

export type EmitInput = {
  params: EmitCardParams;
  writer: CardWriter;
  /** Whose card a new one is; a revision keeps its card's owner. */
  owner: CardOwner;
  agent: CardAgent;
  /** The folder a picture's relative path starts from. */
  cwd?: string;
  now: number;
  /** The id of a card its author names none for, unique among the writer's. */
  newId: string;
  /** The text of the call's `body_file`. */
  bodyFile?: string;
  facts?: CardFacts;
  /** The key of the task that ends when the Owner has read this card, a note that is its answer. */
  answers?: string;
  /** What was found for the file names in the call; undefined when that is not known. */
  found?: FoundNames | undefined;
};

export type Emitted =
  /** `pictures`: how many Crew keeps a copy of for this version. */
  | { status: "shown"; saved: SavedCard; pictures: number }
  /** The Group Leader's `reply` alone: a line on the card's thread, by its number. */
  | { status: "replied"; place: CardPlace; line: number }
  | { status: "refused"; refusal: string };

/** The card of this id, the owner's own first: an id may be in two projects' folders. */
export function placeOfCard({ index }: Pick<CardStore, "index">, cardId: string, owner?: CardOwner): CardPlace | undefined {
  const places = index.placesOf(cardId);
  return places.find((place) => owner && place.owner.kind === owner.kind && place.owner.id === owner.id) ?? places[0];
}

/** Keeps the files that the names on the card, and under it, mean now. */
export function keepLinks({ files }: Pick<CardStore, "files">, place: CardPlace, { card }: SavedCard, found: FoundNames | undefined): void {
  files.keepLinks(place, linksOf(wordsInProse(proseOfCard(card, files.thread(place))), found, files.links(place)));
}

/** The number of the captain's last message on a thread, unless a line since answers it. */
export function waitingMessage(thread: readonly ThreadEntry[]): number | undefined {
  const messages = thread.flatMap((entry) => (entry.kind === "message" ? [entry] : []));
  const asked = messages.filter(({ message }) => message.who === "captain").at(-1);
  return asked && !messages.some(({ message }) => message.answersMessage === asked.line) ? asked.line : undefined;
}

/** The longest `reply`, as the kit has it for a card that is open. */
const REPLY_MAX = 4000;

/**
 * The card with its buttons as the writer listed them; the kit puts the default last, and a UI finds it by its
 * mark. The buttons of a card that has some of the app's stay as the kit arranged them.
 */
function inWritersOrder(saved: SavedCard, listed: EmitCardParams["actions"] = []): SavedCard {
  const placeIn = ({ id }: { id: string }): number => listed.findIndex((action) => action.id === id);
  const { actions } = saved.card;
  if (actions.some((action) => placeIn(action) === -1)) return saved;
  return { ...saved, card: { ...saved.card, actions: [...actions].sort((a, b) => placeIn(a) - placeIn(b)) } };
}

/** The card under its author's own prefix, as the kit tells it. */
const isOwnCard = (cardId: string, { scope }: Pick<CardWriter, "scope">): boolean => cardId.startsWith(`card-${scope ?? ""}-`);

/**
 * The refusal of another agent's card. The kit's own words offer a way in that Crew does not have, so Crew
 * answers before it does.
 */
export const notYours = (cardId: string, { meta }: Pick<CardWriter, "meta">): string =>
  cardMutationText({
    effect: "refused",
    cardId,
    contributor: { label: meta ?? "" },
    display: "available",
    refusal: "another agent put it up, and in Crew a card is its author's alone. Put up a card of your own under another id, and name this one in its body.",
  });

/**
 * A note that is its task's answer: its button says Done, and the press closes the task. A revision that is still
 * a note stays one, whether or not its author says so again.
 */
function withDone(saved: SavedCard, before: SavedCard | undefined, key: string | undefined): SavedCard {
  if (saved.card.actions.length > 0) return saved;
  const kept = before?.card.noteDone?.closesTask === true ? before.card.noteDone : undefined;
  const noteDone = key !== undefined ? { label: ANSWER_DONE_LABEL, restWords: cardAnswerDoneRest(key), closesTask: true } : kept;
  return noteDone ? { ...saved, card: { ...saved.card, noteDone } } : saved;
}

export function emitCard(store: CardStore, { params, writer, owner, agent, cwd, now, newId, bodyFile, facts, answers, found }: EmitInput): Emitted {
  const refusal = buttonRefusal(params.actions);
  if (refusal) return { status: "refused", refusal };
  const words = params.reply?.trim();
  if (words && words.length > REPLY_MAX) return { status: "refused", refusal: `Card refused: reply is at most ${REPLY_MAX} characters; say it shorter. The card and its thread are unchanged.` };
  const cardId = namedCardId(params.id, writer);
  const place = cardId ? placeOfCard(store, cardId, owner) : undefined;
  // The Group Leader may write under any card; what it may not, the kit says.
  if (cardId && place && writer.role !== "firstmate" && !isOwnCard(cardId, writer)) return { status: "refused", refusal: notYours(cardId, writer) };
  const read = place ? store.files.read(place) : undefined;
  if (cardId && read && (read.status === "newer" || read.status === "broken")) {
    return { status: "refused", refusal: `Card refused: the file of card "${cardId}" cannot be read, so it cannot be revised. Nothing was shown.` };
  }
  const named = read?.status === "ok" ? read.saved : undefined;
  const waiting = place && named ? waitingMessage(store.files.thread(place)) : undefined;
  // The line that holds a card's Merge is Crew's to write, never an agent's.
  const source = withoutHeldMark(params.body ?? bodyFile ?? "");
  // A body too long for a card is refused below, with nothing it names read.
  const pictured: PicturedBody =
    source.length <= MAX_CARD_BODY_LENGTH
      ? pictureBody(source, { folder: cwd, kept: (name) => (place ? store.files.picture(place, name) : undefined) })
      : ({ ok: true, body: source, pictures: [], copies: [] });
  if (!pictured.ok) return { status: "refused", refusal: pictured.refusal };
  const resolved: ResolvedCardInput = {
    ...(bodyFile !== undefined ? { bodyFile: source } : {}),
    ...(pictured.pictures.length > 0 ? { body: pictured.body, pictures: pictured.pictures } : {}),
  };
  const made = createCard({
    params: params.body !== undefined ? { ...params, body: source } : params,
    writer,
    owner,
    now,
    newId,
    tools: "commands",
    ...(named ? { named } : {}),
    resolved,
    facts: { ...facts, ...(waiting !== undefined ? { waitingMessage: waiting } : {}) },
  });
  if (!made.ok) return { status: "refused", refusal: kitWords(made.refusal) };
  if (made.kind === "reply") {
    if (!place) throw new Error(`A reply was made for ${made.cardId}, which has no file.`);
    const added = store.files.addMessage(place, made.reply);
    return added.ok ? { status: "replied", place, line: added.number } : { status: "refused", refusal: added.message };
  }
  const written = { owner: made.saved.owner, cardId: made.saved.card.id };
  // First, so a reader never sees a card whose picture is not there.
  for (const { name, bytes } of pictured.copies) store.files.keepPicture(written, name, bytes);
  const saved = withDone(inWritersOrder(made.saved, params.actions), named, answers);
  const kept = store.files.put(saved);
  if (!kept.ok) return { status: "refused", refusal: kept.message };
  // The kit gives the line on an open card alone. The captain's words come with an answer, which closes the
  // card, so the reply to them is on a closed one.
  const reply = made.reply ?? (words ? { who: writer.role, text: words, at: now, ...(params.answers_message !== undefined ? { answersMessage: params.answers_message } : {}) } : undefined);
  if (reply) store.files.addMessage(written, reply);
  keepLinks(store, written, saved, found);
  if (saved.revision === 1) store.reviews.raised(written, now);
  store.agents.keep(written, agent);
  store.index.follow(cardPaths(written).card);
  return { status: "shown", saved, pictures: pictured.copies.length };
}
