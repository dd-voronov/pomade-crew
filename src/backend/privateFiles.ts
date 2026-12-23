// Keeps copies of private files out of what a crewmate's Merge lands: before the card goes up they are taken out of
// the branch, so the card shows what lands; after the press those the Owner wants in it are put back. What was
// taken out is kept on the task's record until the branch lands, since a later card finds it gone from the branch.

import { isAbsolute, relative, resolve } from "node:path";

import { nothingElseText } from "../tasks/leftOutTexts.ts";
import { type LeftOut, TASK_FILE, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { Git } from "./git.ts";
import type { BeforeMergeCard } from "./mergeCards.ts";
import { filesAt } from "./privateCopies/crewCommit.ts";
import { privateFoldersOf } from "./privateCopies/folders.ts";
import { orWhyNot, treeOf } from "./privateCopies/look.ts";
import type { ComparedFolder } from "./privateCopies/originals.ts";
import { copiesInBranch } from "./privateCopies/privateCopies.ts";
import { putBack as putFilesBack, takeOut } from "./privateCopies/takeOut.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import type { BeforeMerge } from "./taskLandings.ts";

export type PrivateFilesOptions = {
  files: Pick<TaskFiles, "read" | "put">;
  index: Pick<TaskIndex, "follow">;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Pick<Git, "main">;
};

export type TakenOut =
  | { ok: false; why: "look" | "git"; reason: string }
  /** `head` is the branch without them, `lookedAt` the commit looked at, and `from` where the branch left main. */
  | { ok: true; head: string; lookedAt: string; from: string; leftOut: LeftOut[] };

/** The two directions of a private file's path as the record keeps it: from the workspace when it is in it. */
export function pathsIn(workspace: string) {
  return {
    short(path: string): string {
      const inside = relative(workspace, path);
      return inside.startsWith("..") || isAbsolute(inside) ? path : inside;
    },
    inFull: (all: readonly LeftOut[]): { path: string; original: string }[] => all.map(({ path, original }) => ({ path, original: resolve(workspace, original) })),
  };
}

/** Those taken out before that are still out: the branch has at their paths what it had where it left main. */
async function stillOut(worktree: string, { leftOut = [], putBack = [] }: Pick<TaskRecord, "leftOut" | "putBack">, from: string, head: string): Promise<LeftOut[]> {
  if (leftOut.length === 0) return [];
  const [before, now] = [await filesAt(worktree, from), await filesAt(worktree, head)];
  return leftOut.filter(({ path, hash }) => before.get(path)?.hash === now.get(path)?.hash && !putBack.some((each) => each.path === path && each.hash === hash));
}

/** Takes the copies of private files out of a branch. `keep` writes down what is out, before the branch changes. */
export async function takeCopiesOut({ workspace, worktree, base, head, folders, known, keep }: {
  workspace: string;
  worktree: string;
  base: string;
  head: string;
  folders: readonly ComparedFolder[];
  known: Pick<TaskRecord, "leftOut" | "putBack">;
  keep: (leftOut: LeftOut[]) => void;
}): Promise<TakenOut> {
  const looked = await copiesInBranch({ worktree, base, head, folders, putBack: known.putBack ?? [] });
  if (!looked.ok) return { ok: false, why: "look", reason: looked.reason };
  const earlier = await orWhyNot(() => stillOut(worktree, known, looked.from, head));
  if (!Array.isArray(earlier)) return { ok: false, why: "look", reason: earlier.reason };
  const found = looked.copies.map(({ path, hash, original, same, mode }): LeftOut => ({ path, hash, original: pathsIn(workspace).short(original), same, mode }));
  const leftOut = [...earlier.filter(({ path, hash }) => !found.some((file) => file.path === path || file.hash === hash)), ...found];
  // First: a stop after the commit would leave a branch nobody knows was changed.
  if (found.length > 0 || earlier.length !== (known.leftOut ?? []).length) keep(leftOut);
  // With nothing to take out the branch is as it is, whatever the crewmate has not committed yet.
  const taken = found.length === 0 ? { ok: true as const, head: looked.head } : await takeOut(worktree, looked);
  return taken.ok ? { ok: true, head: taken.head, lookedAt: looked.head, from: looked.from, leftOut } : { ok: false, why: "git", reason: taken.reason };
}

export function privateFiles({ files, index, workspace, git }: PrivateFilesOptions): { beforeMergeCard: BeforeMergeCard; beforeMerge: BeforeMerge } {
  return {
    async beforeMergeCard({ repo, worktree, branch, task: asked, head }) {
      const folder = taskFolderOf(asked);
      const read = files.read(folder);
      if (read.status !== "ok") return { ok: false, reason: `the file of ${asked.key} cannot be read.` };
      const { task } = read;
      const taken = await takeCopiesOut({
        workspace,
        worktree,
        base: await git.main(repo),
        head,
        folders: privateFoldersOf(workspace, task),
        known: task,
        keep(leftOut) {
          const now = files.read(folder);
          const { leftOut: _before, ...rest } = now.status === "ok" ? now.task : task;
          files.put({ ...rest, ...(leftOut.length > 0 ? { leftOut } : {}) });
          index.follow(`${folder}/${TASK_FILE}`);
        },
      });
      if (!taken.ok) return { ok: false, reason: taken.why === "look" ? `Crew could not check your branch for copies of private files, and shows no merge card without that. ${taken.reason}` : `Crew could not take the copies of private files out of your branch. ${taken.reason} Show the card again.` };
      const { leftOut } = taken;
      const empty = await orWhyNot(async () => (await treeOf(worktree, taken.head)) === (await treeOf(worktree, taken.from)));
      if (typeof empty !== "boolean") return { ok: false, reason: empty.reason };
      if (empty) return { ok: false, reason: leftOut.length > 0 ? nothingElseText(pathsIn(workspace).inFull(leftOut)) : `the branch ${branch} changes nothing on main, so there is nothing to merge.` };
      return { ok: true, head: taken.head, lookedAt: taken.lookedAt, ...(leftOut.length > 0 ? { leftOut } : {}) };
    },

    async beforeMerge({ worktree, head, putBack }) {
      if (putBack.length === 0) return { ok: true };
      const made = await putFilesBack(worktree, head, putBack);
      return made.ok ? { ok: true, added: made.head } : { ok: false, waits: false, reason: `The files you put back could not be put on the branch. ${made.reason}` };
    },
  };
}
