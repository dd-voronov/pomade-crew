// Where the Owner's own words were heard, for a standing direction or a close that only they allow: the card or the
// message the first mate names is read here, and one that is not there, is another group's or holds no words or choice
// of the Owner's is refused. Whether the words say it is the first mate's to judge.

import { type CardPlace, cardPaths } from "pomade-kit/cards";

import type { CardRow } from "../cards/api.ts";
import type { Heard } from "../directions/api.ts";
import { DIRECTION_REFUSALS } from "../directions/words.ts";
import { DIRECTION_REFUSED, PORTED_WORDS as CITED } from "../process/ported/core/orchestrator/captainOverrides.ts";
import { NOTE_DONE_ACTION_ID } from "../process/ported/shared/cardLeave.ts";
import type { CardStore } from "./emitCard.ts";
import { mergeAfter } from "./mergeCards.ts";

/** The Owner's messages to a group's first mate, from its screen. */
export type OwnersMessages = { has(groupId: string, messageId: string): boolean };

export type Cited = { ok: true; heard: Heard } | { ok: false; refusal: string };
export type DirectionSources = (groupId: string, from: string) => Cited;
/** Where the Owner's words or choice were heard, or why there are none of theirs. */
export type OwnersWords = (groupId: string, from: string) => Heard | string;

const MESSAGE = "message:";

export function ownersWordsIn({ store, groupOf, messages }: { store: Pick<CardStore, "files" | "index">; groupOf: (card: CardRow) => string | null; messages: OwnersMessages }): OwnersWords {
  const rowOf = (place: CardPlace): CardRow | undefined => store.index.list({ owner: place.owner }).cards.find(({ path }) => path === cardPaths(place).card);

  /** Why the card holds no words of the Owner's; undefined when it does. */
  const silent = (place: CardPlace): string | undefined => {
    const read = store.files.read(place);
    if (read.status !== "ok") return CITED.noCard({ cited: place.cardId });
    const { saved } = read;
    if (store.files.thread(place).some((entry) => entry.kind === "message" && entry.message.who === "captain")) return undefined;
    if (saved.state !== "answered") return CITED.silentCard({ title: saved.card.title });
    const { button, words, answers } = saved.answered;
    if (words?.trim() || answers?.length) return undefined;
    if (button.id === NOTE_DONE_ACTION_ID) return DIRECTION_REFUSALS.noteDone;
    return mergeAfter(saved.card.actions.filter(({ id }) => id === button.id)) === undefined ? undefined : CITED.mergeClick();
  };

  return (groupId, named) => {
    const from = named.trim();
    if (from.startsWith(MESSAGE)) {
      const message = from.slice(MESSAGE.length).trim();
      return messages.has(groupId, message) ? { from: "message", message } : DIRECTION_REFUSALS.noMessage(message);
    }
    const places = store.index.placesOf(from);
    if (places.length === 0) return CITED.noCard({ cited: from });
    // An id may be in two projects' folders.
    const place = places.find((each) => {
      const row = rowOf(each);
      return row !== undefined && groupOf(row) === groupId;
    });
    return place ? (silent(place) ?? { from: "card", card: from }) : DIRECTION_REFUSALS.otherGroup(from);
  };
}

export const directionSources =
  (ownersWords: OwnersWords): DirectionSources =>
  (groupId, from) => {
    const heard = ownersWords(groupId, from);
    return typeof heard === "string" ? { ok: false, refusal: `${DIRECTION_REFUSED} ${heard}` } : { ok: true, heard };
  };
