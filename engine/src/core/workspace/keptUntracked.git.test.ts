/**
 * What an ended task leaves uncommitted is kept whole, also in a project
 * whose git is told not to look for untracked files.
 */
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { service } from "../../../tests/helpers/workspaceServices";
import { git } from "./git";
import { keptRefFor, WorkspaceService } from "./workspaceService";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

it("keeps commits, edits, removals and untracked files, and removes the copy", async () => {
  const { paths } = await service();
  const workspace = new WorkspaceService(paths, { pool: false });
  const task = await workspace.createTaskWorktree("kept1111");
  await git(task.repoDir, ["config", "status.showUntrackedFiles", "no"]);
  const write = (file: string, text: string) => writeFileSync(join(task.cwd, file), text);
  for (const file of ["timer.txt", "old.txt"]) write(file, "first\n");
  await git(task.cwd, ["add", "-A"]);
  await git(task.cwd, ["commit", "-m", "feat: a timer"]);
  const commit = await git(task.cwd, ["rev-parse", "HEAD"]);
  // The same with untracked files alone: git's own status shows none of them here.
  write("only.txt", "untracked\n");
  expect((await workspace.taskWorkStatus(task)).dirty).toBe(true);
  write("timer.txt", "second\n");
  rmSync(join(task.cwd, "old.txt"));

  expect(await workspace.retireTaskWorktree(task)).toMatchObject({
    outcome: "removed",
    kept: { ref: keptRefFor("kept1111"), dirty: true, unlandedCommits: 1 },
  });
  expect(existsSync(task.cwd)).toBe(false);
  const kept = keptRefFor("kept1111");
  expect(await git(task.repoDir, ["show", `${kept}:timer.txt`])).toBe("second");
  expect(await git(task.repoDir, ["show", `${kept}:only.txt`])).toBe("untracked");
  expect(await git(task.repoDir, ["ls-tree", "--name-only", kept, "old.txt"])).toBe("");
  expect(await git(task.repoDir, ["show", `${kept}^:timer.txt`])).toBe("first");
  expect(await git(task.repoDir, ["rev-parse", `${kept}^`])).toBe(commit);
});

it("keeps what the copy held when the close is cut off after the copy went, and asked again", async () => {
  const { paths } = await service();
  const workspace = new WorkspaceService(paths, { pool: false });
  const task = await workspace.createTaskWorktree("kept2222");
  writeFileSync(join(task.cwd, "timer.txt"), "first\n");
  await git(task.cwd, ["add", "-A"]);
  await git(task.cwd, ["commit", "-m", "feat: a timer"]);
  writeFileSync(join(task.cwd, "sound.txt"), "untracked\n");
  const kept = await workspace.keepUnlandedWork(task);
  await git(task.repoDir, ["worktree", "remove", "--force", task.cwd]);

  expect(await workspace.retireTaskWorktree(task)).toMatchObject({ outcome: "removed" });
  expect(await git(task.repoDir, ["rev-parse", keptRefFor("kept2222")])).toBe(kept?.sha);
  expect(await git(task.repoDir, ["branch", "--list", task.branch])).toBe("");
});
