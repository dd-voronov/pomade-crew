// The cards of a task's crewmate: those that carry the task.

import type { CardPlace, CardState } from "pomade-kit/cards";

import type { TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import type { CardIndex } from "./cardIndex.ts";
import type { CardStore } from "./emitCard.ts";

/** `decides` when it asks the Owner to choose, and does not only tell them something. */
export type OpenCard = { id: string; decides: boolean };

/** When a card asked the Owner to decide: from its last version on, until it was closed or, with null, still. */
export type Decision = { from: number; to: number | null };

export type CrewmateCards = {
  open(task: TaskRecord): OpenCard[];
  decisions(task: TaskRecord): Decision[];
  /** Every card of the crewmate's, closed ones too. */
  places(task: TaskRecord): CardPlace[];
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
  const rowsOf = ({ id, projectId }: TaskRecord, state?: CardState) =>
    store.index.list({ owner: ownerOfProject(projectId), ...(state ? { state } : {}) }).cards.flatMap((row) => (row.status === "ok" && row.taskId === id ? [row] : []));
  return {
    open: (task) => rowsOf(task, "open").map(({ cardId, kind }) => ({ id: cardId, decides: kind !== "note" })),
    decisions: (task) => rowsOf(task).flatMap(({ kind, revisedAt, closedAt }) => (kind === "note" ? [] : [{ from: revisedAt, to: closedAt }])),
    places: (task) => rowsOf(task).map(({ cardId }) => ({ owner: ownerOfProject(task.projectId), cardId })),
    named: (task, name, cards) => cards.find(({ id }) => idsOf(task, name).includes(id)),
    closed: (task, name) => idsOf(task, name).some((id) => store.index.placesOf(id).some((place) => isOwn(task, place))),
  };
}
