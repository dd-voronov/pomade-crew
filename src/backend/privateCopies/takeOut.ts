// Takes the copies of private files out of a branch, and puts back those the Owner wants in it, each with one
// commit of Crew's own.

import { type Committed, crewCommit, filesAt, PUT_BACK, TAKE_OUT } from "./crewCommit.ts";
import { orWhyNot } from "./look.ts";
import type { BranchLooked, FileVersion } from "./privateCopies.ts";

/** A new file is removed, and one that replaced main's gets the content main had where the branch left it. */
export async function takeOut(worktree: string, { head, from, copies }: BranchLooked): Promise<Committed> {
  const before = await orWhyNot(() => filesAt(worktree, from));
  if (!(before instanceof Map)) return { ok: false, cause: "git", reason: before.reason };
  const files = copies.map(({ path }) => {
    const blob = before.get(path);
    return { path, ...(blob ? { blob } : {}) };
  });
  return crewCommit(worktree, head, files, TAKE_OUT);
}

/** Puts files on top of `head` as they were when they were taken out. Asked again, it makes no second commit. */
export const putBack = (worktree: string, head: string, files: readonly (FileVersion & { mode: string })[]): Promise<Committed> =>
  crewCommit(
    worktree,
    head,
    files.map(({ path, hash, mode }) => ({ path, blob: { mode, hash } })),
    PUT_BACK,
  );
