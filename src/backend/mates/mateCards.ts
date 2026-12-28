// The cards a group's leader puts up. They are the group's, not a project's, and stay its own from one session to
// the next. The Owner's press on one goes to it with its next turn, and on the button that says so it also puts what the
// card shows into the group's document. A note of its lists what merged without asking the Owner.

import { createHash } from "node:crypto";

import { cardPaths, type CardPlace, type CardWriter, type EmitCardParams, MAX_CARD_BODY_LENGTH } from "pomade-kit/cards";

import type { CardDelivery } from "../../cards/api.ts";
import { GROUP_DOCUMENT_BUTTON } from "../../mates/groupChange.ts";
import { withMergedList } from "../../cards/mergedWithoutAsking.ts";
import type { DirectionMergesShown } from "../directionMergesShown.ts";
import type { CardStore } from "../emitCard.ts";
import { groupDocumentCard } from "../groupDocumentCard.ts";
import type { GroupDocuments } from "../groupDocuments.ts";
import type { Mates } from "./mates.ts";

export type MateCards = {
  groupOf: Mates["groupOf"];
  writerOf(groupId: string): Pick<CardWriter, "role" | "meta"> & { scope: string };
  /** Why a Group Leader may not put this card up; `body` is the text the card would have. */
  refusalOf(groupId: string, card: EmitCardParams): string | undefined;
  /**
   * The body of a card of its, with what merged without asking: what `before`, the version that is there, lists, and on a
   * note also what no card has listed yet. `listed` is called once the card is up.
   */
  withMerges(groupId: string, body: string, card: { isNote: boolean; before: string | undefined }): { body: string; listed: () => void };
  /** The Owner's answer on the card, on its way to the Group Leader. */
  answer(place: CardPlace, text: string): void;
  of(place: CardPlace): CardDelivery | null;
};

export type MateCardsOptions = {
  mates: Pick<Mates, "groupOf" | "answer" | "answerOf">;
  documents: Pick<GroupDocuments, "read" | "write">;
  store: Pick<CardStore, "files">;
  documentChanged: () => void;
  merges: Pick<DirectionMergesShown, "of" | "shown">;
};

export function mateCards({ mates, documents, store, documentChanged, merges }: MateCardsOptions): MateCards {
  const documentCard = groupDocumentCard({ documents, changed: documentChanged });
  return {
    groupOf: mates.groupOf,
    // The hash names the group's cards on disk, so its words stay.
    writerOf: (groupId) => ({ role: "crewmate", scope: createHash("sha256").update(`first mate of ${groupId}`).digest("hex").slice(0, 8), meta: "Group Leader" }),
    refusalOf(groupId, { actions = [], body = "" }) {
      if (actions.some(({ effect }) => effect?.kind === "merge" || effect?.kind === "settle")) {
        return `Card refused: a merge or a discard is chosen on the crewmate's own card, or as a plain choice on yours that you then carry out. Leave the effect out. Nothing was shown.`;
      }
      return documentCard.refusal(groupId, actions.map(({ id }) => id), body);
    },
    withMerges(groupId, own, { isNote, before }) {
      const waiting = isNote ? merges.of(groupId) : [];
      const body = withMergedList(own, waiting, before);
      // One with no room for them leaves them to the next.
      if (waiting.length > 0 && body.length > MAX_CARD_BODY_LENGTH) return { body: withMergedList(own, [], before), listed: () => {} };
      return { body, listed: () => waiting.length > 0 && merges.shown(groupId, waiting) };
    },
    answer(place, text) {
      const read = store.files.read(place);
      const changes = read.status === "ok" && read.saved.state === "answered" && read.saved.answered.button.id === GROUP_DOCUMENT_BUTTON;
      mates.answer(place.owner.id, cardPaths(place).card, changes ? `${text}\n\n${documentCard.change(place.owner.id, read.saved.card.body)}` : text);
    },
    of: (place) => mates.answerOf(cardPaths(place).card),
  };
}
