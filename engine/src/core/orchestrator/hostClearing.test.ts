/**
 * The host looks through a branch before a review reads its version
 * (`HostCapabilities.clearing`), so the version reviewed is the one it left.
 */
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import type { HostClearing } from "../workspace/hostClearing";
import { WorkspaceService } from "../workspace/workspaceService";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

function world(clearing?: (work: HostClearing) => Promise<string | undefined>) {
  const root = scratchDir("crew-clearing-");
  const workspace = new WorkspaceService({ worktreesDir: root } as never, {
    pool: false,
    ...(clearing ? { clearing } : {}),
  });
  const copy = join(root, "copy");
  execFileSync("git", ["init", "--quiet", copy]);
  writeFileSync(join(copy, "timer.txt"), "Tick");
  return { workspace, copy };
}

it("gives the host the branch and answers with its words", async () => {
  const seen: HostClearing[] = [];
  const at = world(async (work) => {
    seen.push(work);
    return "Left out: a file.";
  });
  const task = { taskId: "ab12cd34", cwd: at.copy, repoDir: "/project", branch: "crew/timer" };
  expect(await at.workspace.clearVersion(task, true)).toBe("Left out: a file.");
  expect(seen).toEqual([
    {
      taskId: "ab12cd34",
      repoDir: "/project",
      worktreeDir: at.copy,
      branch: "crew/timer",
      published: true,
    },
  ]);
});

it("asks nothing for work with no copy of its own, or with no such host", async () => {
  const look = vi.fn(async () => "words");
  const at = world(look);
  expect(existsSync(at.copy)).toBe(true);
  const base = { taskId: "ab12cd34", repoDir: at.copy, branch: "crew/timer" };
  expect(await at.workspace.clearVersion({ ...base, cwd: at.copy }, false)).toBeUndefined();
  expect(await at.workspace.clearVersion({ ...base, cwd: "/gone" }, false)).toBeUndefined();
  expect(await at.workspace.clearVersion({ ...base, cwd: at.copy, branch: "" }, false)).toBeUndefined();
  expect(look).not.toHaveBeenCalled();
  const task = { ...base, cwd: at.copy, repoDir: "/project" };
  expect(await world().workspace.clearVersion(task, false)).toBeUndefined();
});
