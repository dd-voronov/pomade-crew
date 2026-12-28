// Writes the cards and the tasks of every engine as files, in the shapes Crew has for them and in folders of their own
// (`ownFolders.ts`), where nothing of the crew of Pomade's terminals lies. The engine's database is the truth: a file is
// written right after each save, never read back as a command, and written again at the engine's start and at its task's
// or card's next change when it is not what it should be.
//
// Nothing of an engine waits for the disk. What is to be written is noted by its name and made from the engine only when
// its turn comes, one after the other, so a slow disk leaves no more behind than one entry for each task and card. What
// could not be written stays due, and is said once.

import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { cardFileText, cardPaths, cardPlaceOf, parseCardFile, withdrawCard } from "pomade-kit/cards";

import { parseTaskFile, TASK_FILE, taskPlaceOf } from "../../tasks/record.ts";
import { CARD_FILE_END } from "../cardFiles.ts";
import { filesOfCard, type FilesOfCard } from "./cardFileShapes.ts";
import { closedShown, type EngineCard, type EngineMessage, type EnginePast, isOnStage, openShown, type OwnShown } from "./cardShapes.ts";
import { ENDED_NEWS, type RunningGroup, STARTED_NEWS } from "./engines.ts";
import { OWN_CARDS_FOLDER, OWN_TASKS_FOLDER } from "./ownFolders.ts";
import { filesOfTask } from "./taskFileShapes.ts";

const CARDS_NEWS = "inf:cards";
const THREAD_NEWS = "inf:cards:thread";
const PROJECTS_NEWS = "inf:repos";

export type FilesPace = {
  /** An engine tells of one step in several parts. */
  settleMs: number;
  /** The pauses before what failed is tried again; the last one repeats. */
  retryMs: readonly number[];
};
const PACE: FilesPace = { settleMs: 50, retryMs: [1000, 5000, 20_000, 60_000] };

export type EngineFiles = {
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string, payload: unknown) => void;
  /** Settles once nothing is left to write but what failed. */
  settled: () => Promise<void>;
  stop: () => void;
};

type EngineFilesOptions = {
  workspace: string;
  running: () => readonly RunningGroup[];
  say: (words: string) => void;
  pace?: Partial<FilesPace>;
};

/** One group's engine while it runs. */
type Followed = {
  each: RunningGroup;
  unhear: () => void;
  /** Where each task's folder and each card's files lie, by the id. */
  tasks: Map<string, { folder: string; isPlaced: boolean }>;
  cards: Map<string, FilesOfCard["paths"]>;
  /** What each card's file took from its task when it was made. */
  taken: Map<string, { task: string; words: string }>;
  /** The cards on the engine's stage as they were read last, and the words of each as it was noted last. */
  open: Map<string, EngineCard>;
  noted: Map<string, string>;
};

async function whenThere<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

/** Writes a file so that a reader sees the old one or the new one whole; one that holds this already stays as it is. */
async function put(path: string, content: string | Buffer): Promise<void> {
  const bytes = Buffer.from(content);
  if ((await whenThere(() => readFile(path)))?.equals(bytes)) return;
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(`${path}.tmp`, bytes);
    await rename(`${path}.tmp`, path);
  } catch (error) {
    await rm(`${path}.tmp`, { force: true }).catch(() => {});
    throw error;
  }
}
const remove = (path: string): Promise<void> => rm(path, { recursive: true, force: true });
const namesIn = async (folder: string): Promise<string[]> => (await whenThere(() => readdir(folder))) ?? [];
const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function engineFiles({ workspace, running, say, pace }: EngineFilesOptions): EngineFiles {
  const { settleMs, retryMs } = { ...PACE, ...pace };
  const tasksFolder = join(workspace, OWN_TASKS_FOLDER);
  const cardsFolder = join(workspace, OWN_CARDS_FOLDER);
  const groups = new Map<string, Followed>();
  /** What is to be written, by its name; a later note of the same takes the place of the earlier. */
  const due = new Map<string, () => Promise<void>>();
  const failed = new Map<string, () => Promise<void>>();
  let working: Promise<void> | undefined;
  let starting: NodeJS.Timeout | undefined;
  let retry: NodeJS.Timeout | undefined;
  let tries = 0;
  let isBroken = false;
  let stopped = false;
  const hasStopped = (): boolean => stopped;

  const tryAgain = (): void => {
    retry ??= setTimeout(() => {
      retry = undefined;
      for (const [name, write] of failed) if (!due.has(name)) due.set(name, write);
      failed.clear();
      start();
    }, retryMs[Math.min(tries, retryMs.length - 1)]).unref();
    tries += 1;
  };
  const work = async (): Promise<void> => {
    for (let [next] = due; next && !hasStopped(); [next] = due) {
      const [name, write] = next;
      due.delete(name);
      failed.delete(name);
      try {
        await write();
      } catch (error) {
        if (!isBroken) say(`a file of the crew's cards and tasks was not written, and is tried again: ${reasonOf(error)}`);
        isBroken = true;
        if (!due.has(name)) failed.set(name, write);
      }
    }
    if (hasStopped()) return;
    if (failed.size > 0) return tryAgain();
    if (isBroken) say("the files of the crew's cards and tasks are all written again");
    isBroken = false;
    tries = 0;
  };
  function start(): void {
    if (stopped) return;
    working ??= work().finally(() => {
      working = undefined;
      if (due.size > 0) start();
    });
  }
  /** `write` does nothing once its group's engine is another one or gone. */
  const note = (group: Followed, name: string, write: () => Promise<void>): void => {
    if (stopped) return;
    const { id } = group.each.group;
    due.set(`${id} ${name}`, async () => {
      const isGone = (): boolean => groups.get(id) !== group;
      if (isGone()) return;
      try {
        await write();
      } catch (error) {
        // An engine that ends answers nothing more; the next start looks at everything.
        if (!isGone()) throw error;
      }
    });
    starting ??= setTimeout(() => {
      starting = undefined;
      start();
    }, settleMs);
  };

  // --- cards

  const shownOf = (group: Followed, cardId: string): OwnShown | undefined => {
    const { each, open } = group;
    const of = { group: each.group, engine: each.engine, projectOf: each.projectOf, leftOut: () => [], waiting: [] };
    const card = open.get(cardId);
    if (card) return openShown(of, card);
    const whole = each.engine.cards.whole(cardId) as { card: EngineCard; past: EnginePast } | undefined;
    return whole && closedShown(of, { id: cardId, at: whole.past.ending.at, unheard: false }, whole);
  };
  const removeCard = async ({ card, thread, files }: FilesOfCard["paths"]): Promise<void> => {
    // The card goes last: a stop in between leaves one that the next start finds.
    for (const path of [thread, files, card]) await remove(join(cardsFolder, path));
  };
  /** What the file of a card takes from its task: its place, and how it names it. */
  const takenFrom = ({ each }: Followed, taskId: string): string => {
    const { key, title, project } = each.engine.cards.taskOf(taskId) ?? {};
    return JSON.stringify([key, title, project === undefined ? undefined : each.projectOf(project)]);
  };
  const writeCard = async (group: Followed, cardId: string): Promise<void> => {
    const { each, cards, taken } = group;
    const { messages } = (await each.engine.ask(THREAD_NEWS, [cardId])) as { messages: EngineMessage[] };
    const shown = shownOf(group, cardId);
    // Its author has not finished with it.
    if (!shown) return;
    const { taskId } = shown.row;
    if (taskId !== null) taken.set(cardId, { task: taskId, words: takenFrom(group, taskId) });
    let files: FilesOfCard;
    try {
      files = filesOfCard(shown, messages);
    } catch (error) {
      return say(`${each.group.name}: no file can hold the card ${cardId}: ${reasonOf(error)}`);
    }
    const { paths, card, thread, pictures } = files;
    for (const [name, from] of pictures) {
      const bytes = await whenThere(() => readFile(join(workspace, each.data, from)));
      if (bytes) await put(join(cardsFolder, paths.files, name), bytes);
    }
    if (thread === "") await remove(join(cardsFolder, paths.thread));
    else await put(join(cardsFolder, paths.thread), thread);
    await put(join(cardsFolder, paths.card), card);
    const before = cards.get(cardId);
    cards.set(cardId, paths);
    if (before && before.card !== paths.card) await removeCard(before);
  };
  const noteCard = (group: Followed, cardId: string): void => note(group, `card ${cardId}`, () => writeCard(group, cardId));
  /** An open card's file whose card is gone says so, as one that was taken back does; no card's file is ever deleted. */
  const withdraw = async (path: string): Promise<void> => {
    const text = await whenThere(() => readFile(join(cardsFolder, path), "utf8"));
    const read = text === undefined ? undefined : parseCardFile(text, cardPlaceOf(path));
    if (read?.status !== "ok" || read.saved.state !== "open") return;
    const change = withdrawCard(read.saved, { reason: "its task is gone", at: Date.now() });
    if (change.ok) await put(join(cardsFolder, path), cardFileText(change.saved));
  };

  /** Notes each card that is not as it was noted last, and those that are gone. */
  const lookAtCards = async (group: Followed): Promise<void> => {
    const { each, noted, open, cards, taken } = group;
    const list = ((await each.engine.ask("inf:cards:list", [])) as EngineCard[]).filter(isOnStage);
    const there = new Set<string>();
    open.clear();
    for (const card of list) open.set(card.id, card);
    for (const { id, closedAt } of each.engine.records.cards()) {
      there.add(id);
      const card = open.get(id);
      const words = card ? JSON.stringify(card) : closedAt === undefined ? undefined : `closed ${closedAt}`;
      if (words === undefined || noted.get(id) === words) continue;
      noted.set(id, words);
      noteCard(group, id);
    }
    for (const [id, { card }] of cards) {
      if (there.has(id)) continue;
      cards.delete(id);
      noted.delete(id);
      taken.delete(id);
      note(group, `card ${id}`, () => withdraw(card));
    }
  };
  const noteCards = (group: Followed): void => note(group, "cards", () => lookAtCards(group));

  // --- tasks

  const writeTask = async (group: Followed, id: string): Promise<void> => {
    const { each, tasks, taken } = group;
    const task = each.engine.records.task(id);
    if (!task) return;
    const { folder, texts } = filesOfTask(task, { workspace, groupId: each.group.id, projectOf: each.projectOf });
    // The record goes last: a folder without it is no task.
    for (const [name, text] of Object.entries(texts).sort(([a], [b]) => Number(a === TASK_FILE) - Number(b === TASK_FILE))) await put(join(tasksFolder, folder, name), text);
    const before = tasks.get(id);
    tasks.set(id, { folder, isPlaced: task.project === undefined || each.projectOf(task.project) !== undefined });
    if (before && before.folder !== folder) await remove(join(tasksFolder, before.folder));
    // Its cards name it, and lie with its project's. A task may have moved and come back since a card was written.
    const words = takenFrom(group, id);
    for (const [cardId, from] of taken) if (from.task === id && from.words !== words) noteCard(group, cardId);
  };
  const noteTask = (group: Followed, id: string): void => note(group, `task ${id}`, () => writeTask(group, id));
  /** A start that did not come about leaves no folder, as with terminals. */
  const noteGone = (group: Followed, id: string): void =>
    note(group, `task ${id}`, async () => {
      const { folder } = group.tasks.get(id) ?? {};
      if (folder !== undefined) await remove(join(tasksFolder, folder));
      group.tasks.delete(id);
    });

  // --- an engine's start

  /** Finds the group's folders of tasks as they lie. One whose task is gone is that of a start that did not come about, unless a crewmate has worked on it. */
  const findTasks = async (group: Followed): Promise<void> => {
    const { each, tasks } = group;
    const ids = new Set(each.engine.records.tasks());
    let orphans = 0;
    for (const owner of await namesIn(tasksFolder))
      for (const name of await namesIn(join(tasksFolder, owner))) {
        const folder = `${owner}/${name}`;
        const place = taskPlaceOf(folder);
        if (!place) continue;
        const known = ids.has(place.id);
        const text = await whenThere(() => readFile(join(tasksFolder, folder, TASK_FILE), "utf8"));
        if (known) {
          const before = tasks.get(place.id);
          // Two folders of one task: a stop came while it moved.
          if (before && before.folder !== folder) await remove(join(tasksFolder, before.folder));
          tasks.set(place.id, { folder, isPlaced: true });
          continue;
        }
        if (text === undefined) continue;
        const read = parseTaskFile(text, folder);
        if (read.status !== "ok" || read.task.groupId !== each.group.id) continue;
        // An engine without a task may have lost its database: then these files are all there is.
        if (ids.size > 0 && read.task.crewmate === undefined && read.task.status !== "done" && read.task.status !== "dropped") await remove(join(tasksFolder, folder));
        else orphans += 1;
      }
    if (orphans > 0) say(`${each.group.name}: ${orphans} tasks in ${OWN_TASKS_FOLDER} are not in its database; their files stay as they are`);
  };
  const findCards = async (group: Followed): Promise<void> => {
    const { each, cards } = group;
    const ids = new Set(each.engine.records.cards().map(({ id }) => id));
    for (const owner of await namesIn(cardsFolder))
      for (const name of await namesIn(join(cardsFolder, owner))) {
        const path = `${owner}/${name}`;
        const place = name.endsWith(CARD_FILE_END) ? cardPlaceOf(path) : undefined;
        if (!place) continue;
        const id = place.cardId;
        if (!ids.has(id)) {
          const text = await whenThere(() => readFile(join(cardsFolder, path), "utf8"));
          if (text === undefined) continue;
          const read = parseCardFile(text, place);
          if (read.status === "ok" && read.saved.session.startsWith(`${each.group.id}/`)) await withdraw(path);
          continue;
        }
        // A Group Leader's card of another group may have the same name.
        if (place.owner.kind === "group" && place.owner.id !== each.group.id) continue;
        const before = cards.get(id);
        if (before && before.card !== path) await removeCard(before);
        cards.set(id, cardPaths(place));
      }
  };
  const follow = (groupId: string): void => {
    unfollow(groupId);
    const each = running().find(({ group }) => group.id === groupId);
    if (!each || stopped) return;
    const group: Followed = { each, unhear: () => {}, tasks: new Map(), cards: new Map(), taken: new Map(), open: new Map(), noted: new Map() };
    groups.set(groupId, group);
    group.unhear = each.engine.records.onChange(({ tasks, removed, all }) => {
      if (all) say(`${each.group.name}: its tasks were taken out of its database; their files stay as they are`);
      for (const id of tasks) noteTask(group, id);
      if (!all) for (const id of removed) noteGone(group, id);
      noteCards(group);
    });
    note(group, "start", async () => {
      await findTasks(group);
      await findCards(group);
      for (const id of each.engine.records.tasks()) noteTask(group, id);
      noteCards(group);
    });
  };
  function unfollow(groupId: string): void {
    groups.get(groupId)?.unhear();
    groups.delete(groupId);
  }

  return {
    heard(groupId, channel, payload) {
      if (channel === STARTED_NEWS) return follow(groupId);
      if (channel === ENDED_NEWS) return unfollow(groupId);
      const group = groups.get(groupId);
      if (!group) return;
      if (channel === CARDS_NEWS) noteCards(group);
      else if (channel === THREAD_NEWS) noteCard(group, (payload as { cardId: string }).cardId);
      // A task may be there before its project has its place in Pomade's list.
      else if (channel.startsWith(PROJECTS_NEWS)) for (const [id, { isPlaced }] of group.tasks) if (!isPlaced) noteTask(group, id);
    },
    async settled() {
      while (starting !== undefined || working) await (working ?? new Promise((resolve) => setTimeout(resolve, 1)));
    },
    stop() {
      stopped = true;
      clearTimeout(starting);
      clearTimeout(retry);
      for (const id of [...groups.keys()]) unfollow(id);
    },
  };
}
