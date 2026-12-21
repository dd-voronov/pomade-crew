// The cards folder, `<workspace>/Apps/pomade-crew/cards/`, in pomade-kit's layout. This is the one module
// that imports the kit's file functions, and only the backend loads it, so one process writes the folder:
// nothing locks a card file against a second writer. Lint refuses the import anywhere else.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CardChange, CardPlace, CardProblem, NewCardMessage, SavedCard, ThreadEntry } from "pomade-kit/cards";
import { addCardMessage, type CardOnDisk, readCardFile, readCardThread, reviseCardFile, writeCardFile } from "pomade-kit/cards/node";

/** How a card file's name ends; a file being written ends in `.tmp` until it is whole. */
export const CARD_FILE_END = ".card.json";
export const THREAD_FILE_END = ".thread.jsonl";

export const cardsFolderOf = (workspace: string): string => join(workspace, "Apps", "pomade-crew", "cards");

export type CardFiles = {
  readonly folder: string;
  read(place: CardPlace): CardOnDisk;
  thread(place: CardPlace): ThreadEntry[];
  /** Writes a new card, or the next revision of the card that is there. */
  put(saved: SavedCard): CardChange;
  addMessage(place: CardPlace, message: NewCardMessage): { ok: true; number: number } | CardProblem;
  /** The path of every card file, whatever it holds, relative to the folder. */
  paths(): string[];
  /** A file's text; undefined when it is gone. */
  text(path: string): string | undefined;
};

/** What `read` gives; undefined when nothing is there. */
function whenThere<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

export function cardFiles(folder: string): CardFiles {
  return {
    folder,
    read: (place) => readCardFile(folder, place),
    thread: (place) => readCardThread(folder, place),
    put: (saved) => (saved.revision === 1 ? writeCardFile(folder, saved) : reviseCardFile(folder, saved)),
    addMessage: (place, message) => addCardMessage(folder, place, message),
    paths: () =>
      (whenThere(() => readdirSync(folder, { withFileTypes: true })) ?? [])
        .filter((entry) => entry.isDirectory())
        .flatMap(({ name }) => (whenThere(() => readdirSync(join(folder, name))) ?? []).map((file) => `${name}/${file}`))
        .filter((path) => path.endsWith(CARD_FILE_END))
        .sort(),
    text: (path) => whenThere(() => readFileSync(join(folder, path), "utf8")),
  };
}
