// Creating a card: the one way a card gets into the cards folder, whoever writes it. pomade-kit's
// `createCard` checks the call against what Crew knows; then, in one step with nothing between, the file is
// written, the writer's tab and session kept and the index entry made. A refused call writes nothing.

import {
  type CardFacts,
  type CardOwner,
  cardPaths,
  type CardPlace,
  type CardWriter,
  createCard,
  type EmitCardParams,
  namedCardId,
  type ResolvedCardInput,
  type SavedCard,
  type ThreadEntry,
} from "pomade-kit/cards";

import type { CardAgent } from "../cards/api.ts";
import { namingTheCommand } from "../cards/cardCall.ts";
import type { CardAgents } from "./cardAgents.ts";
import type { CardFiles } from "./cardFiles.ts";
import type { CardIndex } from "./cardIndex.ts";

export type CardStore = { files: CardFiles; index: CardIndex; agents: CardAgents };

export type EmitInput = {
  params: EmitCardParams;
  writer: CardWriter;
  /** Whose card a new one is; a revision keeps its card's owner. */
  owner: CardOwner;
  agent: CardAgent;
  now: number;
  /** The id of a card its author names none for, unique among the writer's. */
  newId: string;
  resolved?: ResolvedCardInput;
  facts?: CardFacts;
};

export type Emitted =
  | { status: "shown"; saved: SavedCard }
  /** The first mate's `reply` alone: a line on the card's thread, by its number. */
  | { status: "replied"; place: CardPlace; line: number }
  | { status: "refused"; refusal: string };

/** The card of this id, the owner's own first: an id may be in two projects' folders. */
export function placeOfCard({ index }: Pick<CardStore, "index">, cardId: string, owner?: CardOwner): CardPlace | undefined {
  const places = index.placesOf(cardId);
  return places.find((place) => owner && place.owner.kind === owner.kind && place.owner.id === owner.id) ?? places[0];
}

/** The number of the captain's last message on a thread, unless a line since answers it. */
export function waitingMessage(thread: readonly ThreadEntry[]): number | undefined {
  const messages = thread.flatMap((entry) => (entry.kind === "message" ? [entry] : []));
  const asked = messages.filter(({ message }) => message.who === "captain").at(-1);
  return asked && !messages.some(({ message }) => message.answersMessage === asked.line) ? asked.line : undefined;
}

/** Crew keeps no copy of a picture yet, so a body that names a file would show a hole. */
function pictureRefusal(body: string | undefined): string | undefined {
  const named = [...(body ?? "").matchAll(/<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .map(([, double, single, bare]) => (double ?? single ?? bare ?? "").trim())
    .find((src) => !/^data:/i.test(src));
  return named === undefined
    ? undefined
    : `Card refused: the body's picture "${named.slice(0, 80)}" would not show, since Crew keeps no copies of pictures yet. Put the picture in the body as a data: address, or draw it as svg.`;
}

export function emitCard(store: CardStore, { params, writer, owner, agent, now, newId, resolved, facts }: EmitInput): Emitted {
  const cardId = namedCardId(params.id, writer);
  const place = cardId ? placeOfCard(store, cardId, owner) : undefined;
  const read = place ? store.files.read(place) : undefined;
  if (cardId && read && (read.status === "newer" || read.status === "broken")) {
    return { status: "refused", refusal: `Card refused: the file of card "${cardId}" cannot be read, so it cannot be revised. Nothing was shown.` };
  }
  const named = read?.status === "ok" ? read.saved : undefined;
  const waiting = place && named ? waitingMessage(store.files.thread(place)) : undefined;
  const made = createCard({
    params,
    writer,
    owner,
    now,
    newId,
    tools: "commands",
    ...(named ? { named } : {}),
    ...(resolved ? { resolved } : {}),
    facts: { ...facts, ...(waiting !== undefined ? { waitingMessage: waiting } : {}) },
  });
  if (!made.ok) return { status: "refused", refusal: namingTheCommand(made.refusal) };
  if (made.kind === "reply") {
    if (!place) throw new Error(`A reply was made for ${made.cardId}, which has no file.`);
    const added = store.files.addMessage(place, made.reply);
    return added.ok ? { status: "replied", place, line: added.number } : { status: "refused", refusal: added.message };
  }
  const picture = resolved?.body === undefined ? pictureRefusal(made.saved.card.body) : undefined;
  if (picture) return { status: "refused", refusal: picture };

  const kept = store.files.put(made.saved);
  if (!kept.ok) return { status: "refused", refusal: kept.message };
  const written = { owner: made.saved.owner, cardId: made.saved.card.id };
  if (made.reply) store.files.addMessage(written, made.reply);
  store.agents.keep(written, agent);
  store.index.follow(cardPaths(written).card);
  return { status: "shown", saved: made.saved };
}
