// The private files a branch is compared with: every file under the folders the caller names.

import type { Dirent } from "node:fs";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { join, relative } from "node:path";

import { CouldNotLook } from "./look.ts";

export type ComparedFolder = {
  path: string;
  /** A folder a workspace need not have, such as a project's `private/`: without it there is nothing to compare. */
  mayBeMissing?: boolean;
  /** Whether a file of the folder, by its path in it, is no original. */
  leaves?: (path: string) => boolean;
  /** Folders in it, by their paths there, that are not looked into. */
  without?: readonly string[];
};

export type Original = { path: string; size: number };

/** Git's own data and installed packages hold nothing the Owner wrote. */
const SKIPPED = new Set([".git", "node_modules"]);
/** Files looked at together. */
const AT_ONCE = 32;

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;
const isGone = (error: unknown): boolean => codeOf(error) === "ENOENT";
const unreadable = (path: string, error: unknown): CouldNotLook => new CouldNotLook("unreadable", `${path} cannot be read (${codeOf(error) ?? String(error)}).`, path);

/** Runs `work` on every item, a few at once. */
export async function each<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let item = items[next++]; item !== undefined; item = items[next++]) await work(item);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

/**
 * Every file under the folders, with its size. A symlink inside them is not followed: what it leads to is
 * either in the folder already or outside what the caller named. A folder or a file that goes away while Crew
 * looks is no longer there to be copied; one that is there and cannot be read stops the look.
 */
export async function originalsOf(folders: readonly ComparedFolder[]): Promise<Original[]> {
  const files: string[] = [];
  const walk = async (folder: string, isRoot: boolean, take: (path: string) => void, without: ReadonlySet<string>): Promise<void> => {
    let inside: Dirent[];
    try {
      inside = await readdir(folder, { withFileTypes: true });
    } catch (error) {
      if (isGone(error) && !isRoot) return;
      throw unreadable(folder, error);
    }
    const below: Promise<void>[] = [];
    for (const entry of inside) {
      if (SKIPPED.has(entry.name)) continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!without.has(path)) below.push(walk(path, false, take, without));
      }
      else if (entry.isFile()) take(path);
    }
    await Promise.all(below);
  };
  for (const { path, mayBeMissing = false, leaves, without = [] } of folders) {
    let real: string;
    try {
      real = await realpath(path);
    } catch (error) {
      if (!isGone(error)) throw unreadable(path, error);
      // A link that leads nowhere is not a missing folder: there is one, and Crew cannot reach it.
      const isLink = await lstat(path).then((stat) => stat.isSymbolicLink(), () => false);
      if (isLink) throw unreadable(path, error);
      if (mayBeMissing) continue;
      throw new CouldNotLook("missing", `${path} is not there.`, path);
    }
    const take = (file: string): void => {
      if (leaves?.(relative(real, file)) !== true) files.push(file);
    };
    await walk(real, true, take, new Set(without.map((inside) => join(real, inside))));
  }
  const originals: Original[] = [];
  await each(files, async (path) => {
    try {
      originals.push({ path, size: (await lstat(path)).size });
    } catch (error) {
      if (!isGone(error)) throw unreadable(path, error);
    }
  });
  // The disk answers in any order; the same folders give the same answer.
  return originals.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The content of an original; nothing when it is gone by now. */
export async function contentOf({ path }: Original): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isGone(error)) return undefined;
    throw unreadable(path, error);
  }
}
