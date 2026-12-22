// The cards a group's first mate puts up. They are the group's, not a project's, and stay its own from one session to
// the next. The Owner's press on one goes to it with its next turn, and on the button that says so it also puts what the
// card shows into the group's document. A note of its lists what merged without asking the Owner.

import { createHash } from "node:crypto";

import { cardPaths, type CardPlace, type CardWriter, type EmitCardParams, MAX_CARD_BODY_LENGTH, type SavedCard } from "pomade-kit/cards";

import type { CardDelivery } from "../../cards/api.ts";
import { GROUP_DOCUMENT_BUTTON, withShownChanges } from "../../mates/groupChange.ts";
import { withMergedList } from "../../cards/mergedWithoutAsking.ts";
import type { DirectionMergesShown } from "../directionMergesShown.ts";
import type { CardStore } from "../emitCard.ts";
import type { GroupDocuments } from "../groupDocuments.ts";
import type { Mates } from "./mates.ts";

export type MateCards = {
  groupOf: Mates["groupOf"];
  writerOf(groupId: string): Pick<CardWriter, "role" | "meta"> & { scope: string };
  /** Why a first mate may not put this card up; `body` is the text the card would have. */
  refusalOf(groupId: string, card: EmitCardParams): string | undefined;
  /**
   * The body of a card of its, with what merged without asking: what `before`, the version that is there, lists, and on a
   * note also what no card has listed yet. `listed` is called once the card is up.
   */
  withMerges(groupId: string, body: string, card: { isNote: boolean; before: string | undefined }): { body: string; listed: () => void };
  /** The Owner's answer on the card, on its way to the first mate. */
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

const NOT_SHOWN = "Nothing was shown.";

export function mateCards({ mates, documents, store, documentChanged, merges }: MateCardsOptions): MateCards {
  /** What came of the press for the group's document, for the first mate. */
  const changeDocument = (groupId: string, { card }: SavedCard): string => {
    const { text, version } = documents.read(groupId);
    const made = withShownChanges(text ?? "", card.body);
    if (!made.ok) return `Crew did not change the group's document. ${made.why} It may have changed since the card was made.`;
    if (!documents.write(groupId, made.text, version)) return "Crew did not change the group's document: somebody changed it just now.";
    documentChanged();
    return "Crew put the wording the card shows into the group's document.";
  };
  return {
    groupOf: mates.groupOf,
    writerOf: (groupId) => ({ role: "crewmate", scope: createHash("sha256").update(`first mate of ${groupId}`).digest("hex").slice(0, 8), meta: "First mate" }),
    refusalOf(groupId, { actions = [], body = "" }) {
      if (actions.some(({ effect }) => effect?.kind === "merge" || effect?.kind === "settle")) {
        return `Card refused: a merge or a discard is chosen on the crewmate's own card, or as a plain choice on yours that you then carry out. Leave the effect out. ${NOT_SHOWN}`;
      }
      if (!actions.some(({ id }) => id === GROUP_DOCUMENT_BUTTON)) return undefined;
      const made = withShownChanges(documents.read(groupId).text ?? "", body);
      return made.ok ? undefined : `Card refused: ${GROUP_DOCUMENT_BUTTON} puts the shown wording into the group's document. ${made.why} ${NOT_SHOWN}`;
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
      mates.answer(place.owner.id, cardPaths(place).card, changes ? `${text}\n\n${changeDocument(place.owner.id, read.saved)}` : text);
    },
    of: (place) => mates.answerOf(cardPaths(place).card),
  };
}
