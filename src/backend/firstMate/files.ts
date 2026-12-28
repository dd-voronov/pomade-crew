// The copies of the files the Owner sent the First Mate. They lie beside its record, on this Mac alone, each under an id
// of its own, so that no name of the Owner's is ever a path. The record says which copies are needed (`record.ts`): one is
// written before the message that names it, and goes after the last thing that named it. The Owner's own file is never touched.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

import type { MateFile } from "../../firstMate/api.ts";
import type { EngineFiles } from "../../engine/contract.ts";
import { FILE_BYTES } from "../../engine/sessionApi.ts";
import { engineFilesOf, fileKind, type SentFile } from "../engine/sessionFiles.ts";
import { whenThere } from "../taskFiles.ts";

const NAME_CHARS = 120;
const PICTURE_END = /^\.(png|jpe?g|gif|webp)$/i;
/** What `keep` writes, and nothing else, is taken away again. */
const COPY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.[a-z0-9]{1,16})?$/;
export const isCopyId = (id: unknown): boolean => typeof id === "string" && COPY.test(id) && extname(id) === "";

export type Copies = {
  /** Writes a copy of each; when one cannot be written, there is none of any. */
  keep: (files: readonly SentFile[]) => MateFile[];
  remove: (files: readonly MateFile[]) => void;
  /** Takes away the copies that none of these is. */
  keepOnly: (files: readonly MateFile[]) => void;
  /** Puts all of them aside, for a record that could not be read. */
  putAside: (name: string) => void;
  /** Undefined when the copy is gone. */
  read: (file: MateFile) => Buffer | undefined;
  isThere: (file: MateFile) => boolean;
  /** Absolute. */
  pathOf: (file: MateFile) => string;
};

/** The last part of a path without what no line shows. */
function nameOf(given: string): string {
  const name = (given.split(/[\\/]/).at(-1) ?? "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").trim().slice(0, NAME_CHARS);
  return name === "" || name === "." || name === ".." ? "file" : name;
}

/** Whoever opens a copy goes by its ending: a picture has that of its bytes, and nothing else has one of a picture. */
function storedAs({ id, name, kind, type }: MateFile): string {
  const own = kind === "picture" ? `.${(type ?? "").split("/").at(-1) ?? ""}` : extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,16}$/.test(own) && !(kind === "text" && PICTURE_END.test(own)) ? `${id}${own}` : id;
}

export function copiesIn(folder: string): Copies {
  const pathOf = (file: MateFile): string => join(folder, storedAs(file));
  const remove = (files: readonly MateFile[]): void => files.forEach((file) => rmSync(pathOf(file), { force: true }));
  return {
    keep(files) {
      if (files.length === 0) return [];
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const kept: MateFile[] = [];
      try {
        for (const { name, bytes } of files) {
          const is = fileKind(bytes);
          const file: MateFile = { id: randomUUID(), name: nameOf(name), kind: is.kind, ...(is.kind === "picture" ? { type: is.type } : {}), size: bytes.length };
          kept.push(file);
          writeFileSync(pathOf(file), bytes, { mode: 0o600, flag: "wx" });
        }
      } catch (error) {
        remove(kept);
        throw error;
      }
      return kept;
    },
    remove,
    keepOnly(files) {
      const needed = new Set(files.map(storedAs));
      for (const name of whenThere(() => readdirSync(folder)) ?? []) if (COPY.test(name) && !needed.has(name)) rmSync(join(folder, name), { force: true });
    },
    putAside: (name) => void whenThere(() => renameSync(folder, join(folder, "..", name))),
    read: (file) => whenThere(() => readFileSync(pathOf(file))),
    isThere: (file) => existsSync(pathOf(file)),
    pathOf,
  };
}

/** Whether one message takes them together. */
export const fitTogether = (files: readonly { size: number }[]): boolean => files.reduce((sum, { size }) => sum + size, 0) <= FILE_BYTES;

/** `gone`: copies that are not there any more, so nothing goes. */
export type ToHand = { files: EngineFiles } | { gone: MateFile[] };
/** The files as a group's engine takes them with the Owner's message to its leader. */
export function toHand(copies: Pick<Copies, "read">, files: readonly MateFile[]): ToHand {
  const read = files.map((file) => ({ file, bytes: copies.read(file) }));
  const gone = read.flatMap(({ file, bytes }) => (bytes === undefined ? [file] : []));
  return gone.length > 0 ? { gone } : { files: engineFilesOf(read.flatMap(({ file: { name }, bytes }) => (bytes ? [{ name, bytes }] : [])), true) };
}

export const namesOf = (files: readonly MateFile[]): string => files.map(({ name }) => name).join(", ");
/** For a model: a name stands in quotation marks, on one line. */
export const quotedFile = ({ name, kind }: Pick<MateFile, "name" | "kind">): string => `${JSON.stringify(name)} (${kind})`;
/** A message without words is told by the names of its files. */
export const saidWith = (words: string, files: readonly MateFile[] = []): string => (words.trim() === "" && files.length > 0 ? `(no words, only files: ${files.map(quotedFile).join(", ")})` : words);
