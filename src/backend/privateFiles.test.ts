// The two steps around a merge card on a real repository, with the task's record on disk.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { expect, it } from "vitest";

import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { LeftOut, TaskRecord } from "../tasks/record.ts";
import { gitWorld } from "./git.fixture.ts";
import { privateFiles } from "./privateFiles.ts";
import { taskFiles, tasksFolderOf } from "./taskFiles.ts";
import { tempFolder } from "./tasks.fixture.ts";

const note = (about: string): string => Array.from({ length: 20 }, (_, at) => `Line ${at} of the note on ${about}.\n`).join("");

async function setUp() {
  const workspace = tempFolder();
  const { git, repo, run, branch } = gitWorld(workspace);
  const { worktree } = await branch("crew/timer", "src.txt", note("the timer"));
  const files = taskFiles(tasksFolderOf(workspace));
  const first = taskRecord({ repoDir: relative(workspace, repo), worktreeDir: relative(workspace, worktree), branch: "crew/timer" });
  files.put(first);
  const folder = files.folders()[0] ?? "";
  const task = (): TaskRecord => {
    const read = files.read(folder);
    if (read.status !== "ok") throw new Error(read.status);
    return read.task;
  };
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const steps = privateFiles({ files, index: { follow: () => true }, workspace, git });
  const at = { repo, worktree, branch: "crew/timer" };
  const head = (): string => run(["rev-parse", "HEAD"], worktree);
  return {
    workspace,
    worktree,
    files,
    task,
    head,
    run,
    hidden: (path: string, text: string) => write(join(repo, "private", path), text),
    commit(changed: Record<string, string | null>): string {
      for (const [path, text] of Object.entries(changed)) {
        if (text === null) rmSync(join(worktree, path));
        else write(join(worktree, path), text);
      }
      run(["add", "-A"], worktree);
      run(["commit", "-qm", "work"], worktree);
      return head();
    },
    emit: () => steps.beforeMergeCard({ ...at, task: first, head: head() }),
    async left(): Promise<string[]> {
      const made = await steps.beforeMergeCard({ ...at, task: first, head: head() });
      if (!made.ok) throw new Error(made.reason);
      return (made.leftOut ?? []).map(({ path }) => path);
    },
    press: (putBack: LeftOut[]) => steps.beforeMerge({ ...at, task: task(), cardId: "card-1", head: head(), offer: undefined, putBack }),
  };
}

it("takes a copy out before the card, and keeps it on the task", async () => {
  const { hidden, commit, emit, head, task } = await setUp();
  hidden("plan.md", note("the plan"));
  const looked = commit({ "docs/plan.md": note("the plan") });
  const made = await emit();
  const leftOut = [{ path: "docs/plan.md", hash: expect.any(String), original: "quizlab/private/plan.md", same: true, mode: "100644" }];
  expect(made).toEqual({ ok: true, head: head(), lookedAt: looked, leftOut });
  expect(head()).not.toBe(looked);
  expect(task().leftOut).toEqual(leftOut);
});

it("names a file again on the next card, though it is gone from the branch, until something else is at its path", async () => {
  const { hidden, commit, left } = await setUp();
  hidden("plan.md", note("the plan"));
  hidden("ideas.md", note("ideas"));
  commit({ "docs/plan.md": note("the plan"), "docs/ideas.md": note("ideas") });
  expect(await left()).toEqual(["docs/ideas.md", "docs/plan.md"]);
  expect(await left()).toEqual(["docs/ideas.md", "docs/plan.md"]);
  commit({ "docs/plan.md": note("what players see") });
  expect(await left()).toEqual(["docs/ideas.md"]);
  // The same file under another name is one file.
  commit({ "docs/other.md": note("ideas") });
  expect(await left()).toEqual(["docs/other.md"]);
});

it("takes a copy out again each time it is committed again", async () => {
  const { hidden, commit, left, run, worktree } = await setUp();
  hidden("plan.md", note("the plan"));
  for (let time = 0; time < 3; time += 1) {
    commit({ "docs/plan.md": note("the plan") });
    expect(await left()).toEqual(["docs/plan.md"]);
    expect(run(["ls-files", "docs"], worktree)).toBe("");
  }
});

it("does not ask again about a file the Owner put back, and makes one commit of it", async () => {
  const { hidden, commit, emit, press, files, task, head, left } = await setUp();
  hidden("plan.md", note("the plan"));
  commit({ "docs/plan.md": note("the plan") });
  await emit();
  const shown = head();
  const back = task().leftOut ?? [];
  const made = await press(back);
  expect(made).toEqual({ ok: true, added: head() });
  expect(head()).not.toBe(shown);
  files.put({ ...task(), putBack: back.map(({ path, hash }) => ({ path, hash })) });
  // The landing failed, and the crewmate shows its card again.
  expect(await left()).toEqual([]);
  commit({ "docs/plan.md": `${note("the plan")}One more line.\n` });
  expect(await left()).toEqual(["docs/plan.md"]);
});

it("adds nothing when the Owner puts nothing back", async () => {
  const { press, head } = await setUp();
  const before = head();
  expect(await press([])).toEqual({ ok: true });
  expect(head()).toBe(before);
});

it("refuses the card when the branch has nothing else, each time, and names the files", async () => {
  const { hidden, commit, emit, workspace, run, worktree } = await setUp();
  hidden("plan.md", note("the plan"));
  commit({ "docs/plan.md": note("the plan"), "src.txt": null });
  for (let time = 0; time < 2; time += 1) {
    expect(await emit()).toEqual({ ok: false, reason: expect.stringContaining(`- docs/plan.md, a copy of ${join(workspace, "quizlab/private/plan.md")}`) });
  }
  expect(run(["diff", "--name-only", "main", "HEAD"], worktree)).toBe("");
});

it("refuses the card with the reason when it cannot look, and leaves the branch alone", async () => {
  const { hidden, commit, emit, head, workspace, task } = await setUp();
  hidden("plan.md", note("the plan"));
  const before = commit({ "docs/plan.md": note("the plan") });
  writeFileSync(join(workspace, "Knowledge"), "a file");
  expect(await emit()).toEqual({ ok: false, reason: expect.stringMatching(/could not check your branch.*Knowledge cannot be read/) });
  expect(head()).toBe(before);
  expect(task()).not.toHaveProperty("leftOut");
  expect(task().updatedAt).toBe(NOW);
});
