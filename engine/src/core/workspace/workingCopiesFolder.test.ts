/** The working copies in a folder the host names (`HostAppInfo.workingCopiesDir`), over real git. */

import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it, vi } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { appPathsFor } from "../paths";
import { git } from "./git";
import { WorkspaceService } from "./workspaceService";

vi.setConfig({ testTimeout: 15_000 });

// This file chains real git and is not about the utility-QoS clamp, so what
// the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

it("names tasks, pool, seeds and trash in it, and its own folders without one", () => {
  const folders = (copies?: string) => {
    const paths = appPathsFor("/data", copies);
    return [
      paths.worktreesDir,
      paths.worktreePoolDir,
      paths.worktreeSeedsDir,
      paths.worktreeTrashDir,
    ];
  };
  expect(folders("/copies")).toEqual([
    "/copies/tasks",
    "/copies/pool",
    "/copies/seeds",
    "/copies/trash",
  ]);
  expect(folders()).toEqual([
    "/data/worktrees",
    "/data/worktree-pool",
    "/data/worktree-seeds",
    "/data/worktree-trash",
  ]);
});

it("keeps every working copy there from the start of a task to the next task's reuse", async () => {
  const root = scratchDir("crew-copies-");
  const repo = join(root, "quizlab");
  await git(root, ["init", "--quiet", "--initial-branch=main", repo]);
  await git(repo, ["config", "user.name", "Test"]);
  await git(repo, ["config", "user.email", "user@example.com"]);
  writeFileSync(join(repo, "README.md"), "# QuizLab\n");
  await git(repo, ["add", "-A"]);
  await git(repo, ["commit", "--quiet", "-m", "start"]);

  const data = join(root, "data");
  const copies = join(root, "copies");
  const workspace = new WorkspaceService(appPathsFor(data, copies));
  const first = await workspace.createTaskWorktree("aaaa1111", repo);
  expect(first.cwd).toBe(join(copies, "tasks", "aaaa1111"));

  expect((await workspace.retireTaskWorktree(first)).outcome).toBe("removed");
  await workspace.poolSettled();
  expect(existsSync(first.cwd)).toBe(false);
  const [parked] = workspace.pooledTrees();
  expect(dirname(dirname(parked ?? ""))).toBe(join(copies, "pool"));

  const second = await workspace.createTaskWorktree("bbbb2222", repo);
  expect(second.acquired?.source).toBe("pool");
  expect(second.cwd).toBe(join(copies, "tasks", "bbbb2222"));
  await workspace.poolSettled();
  const kept = existsSync(data) ? readdirSync(data) : [];
  expect(kept.filter((name) => name.startsWith("worktree"))).toEqual([]);
});
