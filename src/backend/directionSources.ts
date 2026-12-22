// Where the Owner's own words for a standing direction were heard: the card or the message the first mate names is read
// here, and one that is not there, is another group's or holds no words or choice of the Owner's is refused. Whether the
// words say what the direction says is the first mate's to judge.

import { type CardPlace, cardPaths } from "pomade-kit/cards";

import type { CardRow } from "../cards/api.ts";
import type { Heard } from "../directions/api.ts";
import { DIRECTION_REFUSALS } from "../directions/words.ts";
import { DIRECTION_REFUSED, PORTED_WORDS as CITED } from "../process/ported/core/orchestrator/captainOverrides.ts";
import { NOTE_DONE_ACTION_ID } from "../process/ported/shared/cardLeave.ts";
import type { CardStore } from "./emitCard.ts";
import { mergeAfter } from "./mergeCards.ts";

/** The Owner's messages to a group's first mate; without a conversation there are none. */
export type OwnersMessages = { has(groupId: string, messageId: string): boolean };

export type Cited = { ok: true; heard: Heard } | { ok: false; refusal: string };
export type DirectionSources = (groupId: string, from: string) => Cited;

const MESSAGE = "message:";

export function directionSources({ store, groupOf, messages }: { store: Pick<CardStore, "files" | "index">; groupOf: (card: CardRow) => string | null; messages: OwnersMessages }): DirectionSources {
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

  const cited = (groupId: string, from: string): Heard | string => {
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

  return (groupId, from) => {
    const heard = cited(groupId, from.trim());
    return typeof heard === "string" ? { ok: false, refusal: `${DIRECTION_REFUSED} ${heard}` } : { ok: true, heard };
  };
}
