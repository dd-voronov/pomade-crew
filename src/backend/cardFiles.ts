// The cards folder, `<workspace>/Apps/pomade-crew/cards/`, in pomade-kit's layout. This is the one module
// that imports the kit's file functions, and only the backend loads it, so one process writes the folder:
// nothing locks a card file against a second writer. Lint refuses the import anywhere else.

import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { CardChange, CardPlace, CardProblem, NewAnswer, NewCardMessage, SavedCard, ThreadEntry } from "pomade-kit/cards";
import { cardPaths } from "pomade-kit/cards";
import { addCardMessage, answerCardFile, type CardOnDisk, readCardFile, readCardThread, reviseCardFile, withdrawCardFile, writeCardFile } from "pomade-kit/cards/node";

/** How a card file's name ends; a file being written ends in `.tmp` until it is whole. */
export const CARD_FILE_END = ".card.json";
export const THREAD_FILE_END = ".thread.jsonl";

/**
 * A line of a card's reviews on one Mac: the card was raised there, or was in front of the Owner from one moment to
 * another.
 */
export type ReviewLine = { kind: "raised"; at: number } | { kind: "review"; from: number; to: number };
const REVIEWS_FILE_END = ".jsonl";
/** How the names of a card's review files begin, a file a Mac; what follows is the Mac's code. */
const reviewsStart = (place: CardPlace): string => `${cardPaths(place).files}.reviews.`;

/** The cards folder, relative to the workspace. */
export const CARDS_FOLDER = "Apps/pomade-crew/cards";
export const cardsFolderOf = (workspace: string): string => join(workspace, CARDS_FOLDER);

/** Where a card's kept picture is, relative to the cards folder: in the card's own folder, beside its file. */
export const picturePath = (place: CardPlace, name: string): string => `${cardPaths(place).files}/${name}`;

export type CardFiles = {
  readonly folder: string;
  read(place: CardPlace): CardOnDisk;
  thread(place: CardPlace): ThreadEntry[];
  /** Writes a new card, or the next revision of the card that is there. */
  put(saved: SavedCard): CardChange;
  /** Closes an open card with the Owner's answer; a problem leaves the file as it is. */
  answer(place: CardPlace, answer: NewAnswer): CardChange;
  /** Takes an open card back, with why; a blank reason is none. */
  withdraw(place: CardPlace, reason: string, at: number): CardChange;
  addMessage(place: CardPlace, message: NewCardMessage): { ok: true; number: number } | CardProblem;
  /** Keeps a picture in the card's folder; its name is made of its bytes, so one already there is the same. */
  keepPicture(place: CardPlace, name: string, bytes: Buffer): void;
  /** A kept picture's bytes; undefined when it is not there. */
  picture(place: CardPlace, name: string): Buffer | undefined;
  /** Adds a line to the card's reviews on this Mac, `mac` being its code. */
  addReview(place: CardPlace, mac: string, line: ReviewLine): void;
  /** The card's reviews on every Mac. */
  reviews(place: CardPlace): ReviewLine[];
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

function reviewLineOf(line: string): ReviewLine[] {
  try {
    const read = JSON.parse(line) as Partial<Record<"kind" | "at" | "from" | "to", unknown>> | null;
    if (read?.kind === "raised" && typeof read.at === "number") return [{ kind: "raised", at: read.at }];
    return read?.kind === "review" && typeof read.from === "number" && typeof read.to === "number" ? [{ kind: "review", from: read.from, to: read.to }] : [];
  } catch {
    // A line a stop cut short.
    return [];
  }
}

export function cardFiles(folder: string): CardFiles {
  const text = (path: string): string | undefined => whenThere(() => readFileSync(join(folder, path), "utf8"));
  const picture = (place: CardPlace, name: string): Buffer | undefined => whenThere(() => readFileSync(join(folder, picturePath(place, name))));
  return {
    folder,
    read: (place) => readCardFile(folder, place),
    thread: (place) => readCardThread(folder, place),
    put: (saved) => (saved.revision === 1 ? writeCardFile(folder, saved) : reviseCardFile(folder, saved)),
    answer: (place, answer) => answerCardFile(folder, place, answer),
    withdraw: (place, reason, at) => withdrawCardFile(folder, place, { ...(reason === "" ? {} : { reason }), at }),
    addMessage: (place, message) => addCardMessage(folder, place, message),
    keepPicture: (place, name, bytes) => {
      if (picture(place, name)?.equals(bytes)) return;
      const path = join(folder, picturePath(place, name));
      mkdirSync(dirname(path), { recursive: true });
      try {
        writeFileSync(`${path}.tmp`, bytes);
        renameSync(`${path}.tmp`, path);
      } catch (error) {
        rmSync(`${path}.tmp`, { force: true });
        throw error;
      }
    },
    picture,
    addReview(place, mac, line) {
      const path = `${reviewsStart(place)}${mac}${REVIEWS_FILE_END}`;
      const before = text(path) ?? "";
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      appendFileSync(join(folder, path), `${before === "" || before.endsWith("\n") ? "" : "\n"}${JSON.stringify(line)}\n`);
    },
    reviews(place) {
      const start = reviewsStart(place);
      const owner = dirname(start);
      return (whenThere(() => readdirSync(join(folder, owner))) ?? [])
        .map((name) => `${owner}/${name}`)
        .filter((path) => path.startsWith(start) && path.endsWith(REVIEWS_FILE_END))
        .flatMap((path) => (text(path) ?? "").split("\n"))
        .flatMap(reviewLineOf);
    },
    paths: () =>
      (whenThere(() => readdirSync(folder, { withFileTypes: true })) ?? [])
        .filter((entry) => entry.isDirectory())
        .flatMap(({ name }) => (whenThere(() => readdirSync(join(folder, name))) ?? []).map((file) => `${name}/${file}`))
        .filter((path) => path.endsWith(CARD_FILE_END))
        .sort(),
    text,
  };
}
