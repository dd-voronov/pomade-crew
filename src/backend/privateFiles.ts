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

export function privateFiles({ files, index, workspace, git }: PrivateFilesOptions): { beforeMergeCard: BeforeMergeCard; beforeMerge: BeforeMerge } {
  const fromWorkspace = (path: string): string => {
    const inside = relative(workspace, path);
    return inside.startsWith("..") || isAbsolute(inside) ? path : inside;
  };
  const inFull = (all: readonly LeftOut[]): { path: string; original: string }[] => all.map(({ path, original }) => ({ path, original: resolve(workspace, original) }));

  /** Those taken out before that are still out: the branch has at their paths what it had where it left main. */
  const stillOut = async (worktree: string, { leftOut = [], putBack = [] }: TaskRecord, from: string, head: string): Promise<LeftOut[]> => {
    if (leftOut.length === 0) return [];
    const [before, now] = [await filesAt(worktree, from), await filesAt(worktree, head)];
    return leftOut.filter(({ path, hash }) => before.get(path)?.hash === now.get(path)?.hash && !putBack.some((each) => each.path === path && each.hash === hash));
  };

  return {
    async beforeMergeCard({ repo, worktree, branch, task: asked, head }) {
      const folder = taskFolderOf(asked);
      const read = files.read(folder);
      if (read.status !== "ok") return { ok: false, reason: `the file of ${asked.key} cannot be read.` };
      const { task } = read;
      const looked = await copiesInBranch({ worktree, base: await git.main(repo), head, folders: privateFoldersOf(workspace, task), putBack: task.putBack ?? [] });
      if (!looked.ok) return { ok: false, reason: `Crew could not check your branch for copies of private files, and shows no merge card without that. ${looked.reason}` };
      const earlier = await orWhyNot(() => stillOut(worktree, task, looked.from, head));
      if (!Array.isArray(earlier)) return { ok: false, reason: earlier.reason };
      const found = looked.copies.map(({ path, hash, original, same, mode }): LeftOut => ({ path, hash, original: fromWorkspace(original), same, mode }));
      const leftOut = [...earlier.filter(({ path, hash }) => !found.some((file) => file.path === path || file.hash === hash)), ...found];
      if (found.length > 0 || earlier.length !== (task.leftOut ?? []).length) {
        // First: a stop after the commit would leave a branch nobody knows was changed.
        const now = files.read(folder);
        const { leftOut: _before, ...rest } = now.status === "ok" ? now.task : task;
        files.put({ ...rest, ...(leftOut.length > 0 ? { leftOut } : {}) });
        index.follow(`${folder}/${TASK_FILE}`);
      }
      const taken = await takeOut(worktree, looked);
      if (!taken.ok) return { ok: false, reason: `Crew could not take the copies of private files out of your branch. ${taken.reason} Show the card again.` };
      const empty = await orWhyNot(async () => (await treeOf(worktree, taken.head)) === (await treeOf(worktree, looked.from)));
      if (typeof empty !== "boolean") return { ok: false, reason: empty.reason };
      if (empty) return { ok: false, reason: leftOut.length > 0 ? nothingElseText(inFull(leftOut)) : `the branch ${branch} changes nothing on main, so there is nothing to merge.` };
      return { ok: true, head: taken.head, lookedAt: looked.head, ...(leftOut.length > 0 ? { leftOut } : {}) };
    },

    async beforeMerge({ worktree, head, putBack }) {
      if (putBack.length === 0) return { ok: true };
      const made = await putFilesBack(worktree, head, putBack);
      return made.ok ? { ok: true, added: made.head } : { ok: false, waits: false, reason: `The files you put back could not be put on the branch. ${made.reason}` };
    },
  };
}
