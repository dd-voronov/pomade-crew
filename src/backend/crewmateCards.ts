// The cards of a task's crewmate. A card names no task, so its crewmate's cards are those its agent wrote: from
// the tab it is in, or in its session.

import type { CardPlace } from "pomade-kit/cards";

import type { TaskRecord } from "../tasks/record.ts";
import { ownerOfProject, writerOf } from "./caller.ts";
import type { CardIndex } from "./cardIndex.ts";
import { writerOfCard } from "./cardService.ts";
import type { CardStore } from "./emitCard.ts";

/** `decides` when it asks the Owner to choose, and does not only tell them something. */
export type OpenCard = { id: string; decides: boolean };

export type CrewmateCards = {
  open(task: TaskRecord): OpenCard[];
  /** The card a crewmate means by an id: the card's own, or the shorter one it gave with `emit`. */
  named(task: TaskRecord, name: string, cards: readonly OpenCard[]): OpenCard | undefined;
  /** Whether the name is a card of the crewmate's that has closed. */
  closed(task: TaskRecord, name: string): boolean;
};

export function crewmateCards(store: Pick<CardStore, "files" | "agents"> & { index: Pick<CardIndex, "list" | "placesOf"> }): CrewmateCards {
  const isOwn = ({ crewmate }: TaskRecord, place: CardPlace): boolean => {
    const writer = writerOfCard(store, place);
    if (!crewmate || !writer) return false;
    return writer.tabId === crewmate.tabId || (crewmate.sessionId !== undefined && writer.sessionId === crewmate.sessionId);
  };
  const idsOf = ({ crewmate }: TaskRecord, name: string): string[] =>
    crewmate ? [name, `card-${writerOf({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, undefined).scope}-${name}`] : [name];
  return {
    open(task) {
      const owner = ownerOfProject(task.projectId);
      return store.index
        .list({ owner, state: "open" })
        .cards.flatMap((row) => (row.status === "ok" && isOwn(task, { owner, cardId: row.cardId }) ? [{ id: row.cardId, decides: row.kind !== "note" }] : []));
    },
    named: (task, name, cards) => cards.find(({ id }) => idsOf(task, name).includes(id)),
    closed: (task, name) => idsOf(task, name).some((id) => store.index.placesOf(id).some((place) => isOwn(task, place))),
  };
}
