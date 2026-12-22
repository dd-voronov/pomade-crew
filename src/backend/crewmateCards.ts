// The cards of a task's crewmate: those that carry the task.

import type { CardPlace } from "pomade-kit/cards";

import type { TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import type { CardIndex } from "./cardIndex.ts";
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

/** The ids a crewmate may mean by a name: a card's id carries its task's. */
const idsOf = ({ id }: Pick<TaskRecord, "id">, name: string): string[] => [name, `card-${id}-${name}`];

export function crewmateCards(store: Pick<CardStore, "files"> & { index: Pick<CardIndex, "list" | "placesOf"> }): CrewmateCards {
  const isOwn = ({ id }: TaskRecord, place: CardPlace): boolean => {
    const read = store.files.read(place);
    return read.status === "ok" && read.saved.card.taskId === id;
  };
  return {
    open: ({ id, projectId }) =>
      store.index
        .list({ owner: ownerOfProject(projectId), state: "open" })
        .cards.flatMap((row) => (row.status === "ok" && row.taskId === id ? [{ id: row.cardId, decides: row.kind !== "note" }] : [])),
    named: (task, name, cards) => cards.find(({ id }) => idsOf(task, name).includes(id)),
    closed: (task, name) => idsOf(task, name).some((id) => store.index.placesOf(id).some((place) => isOwn(task, place))),
  };
}
