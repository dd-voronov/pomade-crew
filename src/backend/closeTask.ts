// What follows once a task has closed, whoever closed it: its open cards go, its turns, its hold and the texts for its
// crewmate are forgotten, and the crewmates that wait on it hear that they can go on.

import { cardPaths } from "pomade-kit/cards";

import type { CardsChanged } from "../cards/api.ts";
import { dependencyClosedText } from "../tasks/landingTexts.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import type { CardStore } from "./emitCard.ts";
import type { KeptTexts } from "./keptTexts.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { waitersOf } from "./taskWaits.ts";

export type AfterCloseOptions = {
  files: TaskFiles;
  index: TaskIndex;
  store: Pick<CardStore, "files" | "index">;
  /** The task in a folder closed: nothing is kept of its crewmate. */
  forget: (folder: string) => void;
  messages: Pick<KeptTexts, "deliver" | "drop">;
  changed: (change: CardsChanged) => void;
  now: () => number;
};

/** `once` names the closing: done twice, it tells the waiting crewmates once. */
export type AfterClose = (task: TaskRecord, outcome: "done" | "dropped", once: string) => void;

export const afterClose =
  ({ files, index, store, forget, messages, changed, now }: AfterCloseOptions): AfterClose =>
  (task, outcome, once) => {
    const owner = ownerOfProject(task.projectId);
    // There is no crewmate to answer to.
    const retired = store.index.list({ owner, state: "open" }).cards.flatMap((row) => {
      const place = { owner, cardId: row.cardId };
      if (row.status !== "ok" || row.taskId !== task.id || !store.files.withdraw(place, "Its task is closed.", now()).ok) return [];
      store.index.follow(cardPaths(place).card);
      return [place];
    });
    if (retired.length > 0) changed({ cards: retired });
    const folder = taskFolderOf(task);
    forget(folder);
    messages.drop(folder);
    for (const waiter of waitersOf(files, index, task)) messages.deliver(taskFolderOf(waiter), dependencyClosedText(waiter, task, outcome), once);
  };
