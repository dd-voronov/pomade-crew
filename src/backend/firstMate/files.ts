// The copies of the files the Owner sent the First Mate. They lie in a folder of the workspace beside its documents, where
// the Owner sees, opens and deletes them, each under a name that can be read. File sync takes the folder to the
// Owner's other Macs and brings what those put there, while the record stays on one Mac. So the record lists the copies it
// made, each by its name and the hash of its bytes (`Copy`), and Crew takes away only what is still that: a file of the
// Owner's, of another Mac's, or one that was changed since stays.
//
// A copy is listed before it is there, and named by a message after that (`record.ts`). It is written elsewhere first, so it
// is in the folder whole or not at all, and no file that is there is ever written over.

import { createHash, randomUUID } from "node:crypto";
import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

import type { MateFile } from "../../firstMate/api.ts";
import type { EngineFiles, EnginePictureType } from "../../engine/contract.ts";
import { FILE_BYTES } from "../../engine/sessionApi.ts";
import { engineFilesOf, fileKind, pictureType, type SentFile } from "../engine/sessionFiles.ts";
import { whenThere } from "../taskFiles.ts";
import { MATE_FOLDER } from "./documents.ts";

/** Relative to the workspace. */
export const COPIES_FOLDER = `${MATE_FOLDER}/files`;

const NAME_CHARS = 120;
/** A folder takes a name of 255 bytes; the rest is room for what tells two of one name apart. */
const NAME_BYTES = 200;
const PICTURE_ENDS: Record<EnginePictureType, readonly string[]> = { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/gif": [".gif"], "image/webp": [".webp"] };
const isPictureEnd = (end: string): boolean => Object.values(PICTURE_ENDS).some((ends) => ends.includes(end));
/** Agents that work in the workspace take a file of such a name for their instructions. */
const INSTRUCTIONS = ["claude.md", "claude.local.md", "agents.md", "gemini.md"];

/** A copy that Crew made on this Mac: the id of its `MateFile`, its name in the folder, and the hash of its bytes. */
export type Copy = { id: string; name: string; hash: string };
export type NewCopy = { file: MateFile; copy: Copy; bytes: Buffer };
/** A file as it lies in the folder; `at` is when it was written. */
export type InFolder = { name: string; size: number; at: number };

export type Copies = {
  /** What the copies of these are to be; nothing is written yet. No name is one that is there or that `made` has. */
  plan: (files: readonly SentFile[], made: readonly Copy[]) => NewCopy[];
  /** When one cannot be written, there is none of any. */
  write: (copies: readonly NewCopy[]) => void;
  /** Takes away those that are still as Crew wrote them, and what a stop left half written. */
  remove: (copies: readonly Copy[]) => void;
  /** Undefined when the copy is gone; one the Owner wrote in since is still there. */
  read: (copy: Copy) => Buffer | undefined;
  /** Absolute; undefined as in `read`. */
  pathOf: (copy: Copy) => string | undefined;
  /** What the folder holds, whoever put it there, the newest first. */
  list: () => InFolder[];
  /** Takes away the file of this name in the folder, whatever it is; one that is not there is no matter. */
  delete: (name: string) => void;
};

const hashOf = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
const COPY_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isCopyId = (id: unknown): boolean => typeof id === "string" && COPY_ID.test(id);
/** A name in the folder and no way out of it. */
export const isPlainName = (name: unknown): name is string => typeof name === "string" && name !== "" && !name.startsWith(".") && !name.includes("/") && !name.includes("\0");

/** The last part of a path without what no line shows. */
function nameOf(given: string): string {
  const name = (given.split(/[\\/]/).at(-1) ?? "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").trim().slice(0, NAME_CHARS);
  return name === "" || name === "." || name === ".." ? "file" : name;
}

const sameForm = (name: string): string => name.normalize("NFC");
/** Equal for two names that a Mac's disk takes for one. */
const folded = (name: string): string => sameForm(name).toUpperCase().toLowerCase();
function cut(text: string, bytes: number): string {
  let kept = "";
  for (const each of text) {
    if (Buffer.byteLength(kept + each) > bytes) break;
    kept += each;
  }
  return kept;
}

/**
 * The Owner's name as a file's: with plain spaces, so that a model can write it out again, and with no dot in front. Whoever opens it goes by
 * its ending: a picture has that of its bytes, and nothing else has one of a picture. `isTaken` is asked until a name is free.
 */
function freeName(given: string, bytes: Buffer, isTaken: (name: string) => boolean): string {
  const name = sameForm(nameOf(given)).replace(/\p{C}/gu, "").replace(/\s+/g, " ").replace(/^[. ]+/, "").trim() || "file";
  const own = extname(name).toLowerCase();
  const type = pictureType(bytes);
  const fits = type ? PICTURE_ENDS[type].includes(own) : /^\.[a-z0-9]{1,16}$/.test(own) && !isPictureEnd(own);
  const end = fits ? own : type ? (PICTURE_ENDS[type][0] ?? "") : isPictureEnd(own) ? (fileKind(bytes).kind === "text" ? ".txt" : ".bin") : "";
  const stem = fits || (type && isPictureEnd(own)) ? name.slice(0, -own.length) : name;
  for (let count = 1; ; count += 1) {
    const free = `${cut(stem, NAME_BYTES).trimEnd()}${count === 1 ? "" : ` ${count}`}${end}`;
    if (!isTaken(free)) return free;
  }
}

/** `coming`: a folder of Crew's own, for a copy that is still being written. */
export function copiesIn(folder: string, coming: string): Copies {
  /** A link could lead anywhere, so nothing is read, written or taken away through one. */
  const isFolder = (): boolean => whenThere(() => lstatSync(folder))?.isDirectory() === true;
  const names = (): string[] => (isFolder() ? (whenThere(() => readdirSync(folder)) ?? []) : []);
  /** For what the Owner asks for, who hears why it can't be. */
  const noLink = (): void => {
    if (!isFolder() && whenThere(() => lstatSync(folder))) throw new Error(`${COPIES_FOLDER} is a link or a file, not a folder.`);
  };
  const clearComing = (): void => rmSync(coming, { recursive: true, force: true });
  /** By its exact name: a disk that knows no capitals gives a file for the name of another. */
  const pathOfName = (name: string): string | undefined => {
    const found = names().find((each) => sameForm(each) === name);
    const path = found === undefined ? undefined : join(folder, found);
    return path !== undefined && whenThere(() => lstatSync(path))?.isFile() ? path : undefined;
  };
  const bytesAt = (path: string): Buffer | undefined => whenThere(() => readFileSync(path, { flag: constants.O_RDONLY | constants.O_NOFOLLOW }));
  const read = ({ name }: Copy): Buffer | undefined => {
    const path = pathOfName(name);
    const bytes = path === undefined ? undefined : bytesAt(path);
    if (!bytes || !isPictureEnd(extname(name))) return bytes;
    // What is no picture any more would break the run that opens it as one.
    const type = pictureType(bytes);
    return type && PICTURE_ENDS[type].includes(extname(name)) ? bytes : undefined;
  };
  return {
    plan(files, made) {
      const taken = new Set([...INSTRUCTIONS, ...(files.length > 0 ? names() : []), ...made.map(({ name }) => name)].map(folded));
      return files.map(({ name: given, bytes }) => {
        const is = fileKind(bytes);
        const id = randomUUID();
        const name = freeName(given, bytes, (each) => taken.has(folded(each)));
        taken.add(folded(name));
        return { file: { id, name: nameOf(given), kind: is.kind, ...(is.kind === "picture" ? { type: is.type } : {}), size: bytes.length }, copy: { id, name, hash: hashOf(bytes) }, bytes };
      });
    },
    write(copies) {
      if (copies.length === 0) return;
      noLink();
      mkdirSync(folder, { recursive: true });
      mkdirSync(coming, { recursive: true, mode: 0o700 });
      const written: string[] = [];
      try {
        for (const { copy, bytes } of copies) {
          const [draft, path] = [join(coming, copy.id), join(folder, copy.name)];
          writeFileSync(draft, bytes, { mode: 0o600 });
          copyFileSync(draft, path, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
          written.push(path);
        }
      } catch (error) {
        for (const path of written) rmSync(path, { force: true });
        throw error;
      } finally {
        clearComing();
      }
    },
    remove(copies) {
      clearComing();
      for (const { name, hash } of copies) {
        const path = pathOfName(name);
        const bytes = path === undefined ? undefined : bytesAt(path);
        if (path !== undefined && bytes && hashOf(bytes) === hash) whenThere(() => unlinkSync(path));
      }
    },
    read,
    pathOf: (copy) => (isPictureEnd(extname(copy.name)) && !read(copy) ? undefined : pathOfName(copy.name)),
    list() {
      noLink();
      return names()
        .flatMap((name): InFolder[] => {
          const is = name.startsWith(".") ? undefined : whenThere(() => lstatSync(join(folder, name)));
          return is?.isFile() ? [{ name, size: is.size, at: is.mtimeMs }] : [];
        })
        .sort((a, b) => b.at - a.at || a.name.localeCompare(b.name));
    },
    delete(name) {
      noLink();
      const path = isPlainName(name) ? pathOfName(sameForm(name)) : undefined;
      if (path !== undefined) whenThere(() => unlinkSync(path));
    },
  };
}

/** Whether one message takes them together. */
export const fitTogether = (files: readonly { size: number }[]): boolean => files.reduce((sum, { size }) => sum + size, 0) <= FILE_BYTES;

/** `gone`: copies that are not there any more, so nothing goes. */
export type ToHand = { files: EngineFiles } | { gone: MateFile[] };
/** The files as a group's engine takes them with the Owner's message to its leader. */
export function toHand(copies: { read: (file: MateFile) => Buffer | undefined }, files: readonly MateFile[]): ToHand {
  const read = files.map((file) => ({ file, bytes: copies.read(file) }));
  // One that has grown since may be more than an engine takes.
  const isTooMuch = !fitTogether(read.map(({ bytes }) => ({ size: bytes?.length ?? 0 })));
  const gone = read.flatMap(({ file, bytes }) => (bytes === undefined || (isTooMuch && bytes.length > file.size) ? [file] : []));
  return gone.length > 0 ? { gone } : { files: engineFilesOf(read.flatMap(({ file: { name }, bytes }) => (bytes ? [{ name, bytes }] : [])), true) };
}

export const namesOf = (files: readonly MateFile[]): string => files.map(({ name }) => name).join(", ");
/** For a model: a name stands in quotation marks, on one line. */
export const quotedFile = ({ name, kind }: Pick<MateFile, "name" | "kind">): string => `${JSON.stringify(name)} (${kind})`;
/** A message without words is told by the names of its files. */
export const saidWith = (words: string, files: readonly MateFile[] = []): string => (words.trim() === "" && files.length > 0 ? `(no words, only files: ${files.map(quotedFile).join(", ")})` : words);
