// What Crew has git and `pomade-git` do, on a real repository.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { BUILT_POMADE_GIT, gitWorld } from "./git.fixture.ts";
import { gitOf } from "./git.ts";
import { tempFolder } from "./tasks.fixture.ts";

const TIMER = "crew/add-a-timer-1a2b";

test("a branch lands as one commit with the words given, once, and goes with its worktree", async () => {
  const { git, repo, run, commit, branch } = gitWorld(tempFolder());
  const { worktree } = await branch(TIMER, "timer.md");
  commit(worktree, "sound.md", "Tock\n", "feat: add a sound\n\nIt is quiet.");
  expect(await git.ahead(repo, TIMER)).toBe(2);
  expect(await git.messages(repo, TIMER)).toEqual(["feat: write timer.md", "feat: add a sound\n\nIt is quiet."]);
  expect(await git.version(repo, TIMER)).toBe(run(["rev-parse", TIMER]));
  expect(await git.parents(repo, run(["rev-parse", TIMER]))).toEqual([run(["rev-parse", `${TIMER}~1`])]);

  const landed = await git.merge(repo, TIMER, "feat: add a timer\n\nA question closes after 30 seconds.");
  expect(landed).toEqual({ ok: true, commit: run(["rev-parse", "main"]) });
  expect(run(["log", "-1", "--format=%B", "main"])).toContain("feat: add a timer\n\nA question closes after 30 seconds.");
  expect(run(["rev-list", "--count", "main"])).toBe("2");
  expect(run(["rev-list", "--parents", "-n", "1", "main"]).split(" ")).toHaveLength(2);
  // A second try of the same landing changes nothing and names the same commit.
  expect(await git.merge(repo, TIMER, "feat: again")).toEqual(landed);

  expect(await git.remove(repo, TIMER)).toEqual({ ok: true });
  expect(await git.version(repo, TIMER)).toBeUndefined();
  expect(existsSync(worktree)).toBe(false);
  expect(await git.remove(repo, TIMER)).toEqual({ ok: true });
});

test("a merge that cannot be says why, and main stays as it was", async () => {
  const { git, repo, run, commit, branch } = gitWorld(tempFolder());
  const { worktree } = await branch(TIMER, "quiz.md", "Two\n");
  const before = run(["rev-parse", "main"]);

  writeFileSync(join(worktree, "notes.md"), "");
  expect(await git.uncommitted(worktree)).toBe(1);
  expect(await git.merge(repo, TIMER, "feat: x")).toMatchObject({ ok: false, why: "refused", reason: expect.stringContaining("1 uncommitted change in its worktree") });
  commit(worktree, "notes.md", "Note\n");

  writeFileSync(join(repo, "draft.md"), "");
  expect(await git.uncommitted(repo)).toBe(1);
  expect(await git.merge(repo, TIMER, "feat: x")).toMatchObject({ ok: false, why: "refused", reason: expect.stringContaining("There are uncommitted changes on main here.") });
  expect(run(["rev-parse", "main"])).toBe(before);

  const moved = commit(repo, "draft.md", "Draft\n") && commit(repo, "quiz.md", "Three\n");
  expect(await git.merge(repo, TIMER, "feat: x")).toMatchObject({ ok: false, why: "conflict", files: ["quiz.md"], reason: expect.stringContaining("Nothing was changed") });
  expect(run(["rev-parse", "main"])).toBe(moved);
  expect(run(["status", "--porcelain"])).toBe("");
  expect(readFileSync(join(repo, "quiz.md"), "utf8")).toBe("Three\n");

  expect(await git.remove(repo, TIMER)).toMatchObject({ ok: false, why: "refused", reason: expect.stringContaining("has not landed on main") });
  expect(await git.merge(repo, "crew/none", "feat: x")).toMatchObject({ ok: false, why: "refused" });
});

test.skipIf(BUILT_POMADE_GIT !== undefined)("an agent at work in the project's folder is told from a refusal", async () => {
  const { git, repo, home, branch } = gitWorld(tempFolder());
  await branch(TIMER, "timer.md");
  writeFileSync(join(home, "agent-at-work"), "codex");
  expect(await git.merge(repo, TIMER, "feat: x")).toMatchObject({ ok: false, why: "agents", reason: expect.stringContaining("An agent is working here (codex in") });
});

test("discard drops a branch at the commit named and nothing that is not committed", async () => {
  const { git, repo, run, commit, branch } = gitWorld(tempFolder());
  const { worktree, tip } = await branch(TIMER, "timer.md");
  writeFileSync(join(worktree, "notes.md"), "");
  expect(await git.discard(repo, TIMER, tip)).toMatchObject({ ok: false, reason: expect.stringContaining("did not remove the worktree") });
  const newer = commit(worktree, "notes.md", "Note\n");
  expect(await git.discard(repo, TIMER, tip)).toMatchObject({ ok: false, reason: expect.stringContaining(`is at ${newer.slice(0, 7)}`) });
  expect(run(["rev-parse", TIMER])).toBe(newer);
  expect(await git.discard(repo, TIMER, newer)).toEqual({ ok: true });
  expect(await git.version(repo, TIMER)).toBeUndefined();
  expect(existsSync(worktree)).toBe(false);
  expect(run(["cat-file", "-t", newer])).toBe("commit");
  expect(await git.discard(repo, TIMER, newer)).toEqual({ ok: true });
});

test("a folder with no repository of its own names the one that tracks it, and none when that ignores it", async () => {
  const cookbook = join(tempFolder(), "cookbook");
  for (const folder of ["bread", "drafts"]) mkdirSync(join(cookbook, folder), { recursive: true });
  const git = gitOf();
  expect(await git.trackedBy(join(cookbook, "bread"))).toBeUndefined();
  execFileSync("git", ["-C", cookbook, "init", "-q"]);
  writeFileSync(join(cookbook, ".gitignore"), "/drafts/\n");
  expect(await git.trackedBy(join(cookbook, "bread"))).toBe("cookbook");
  expect(await git.trackedBy(join(cookbook, "drafts"))).toBeUndefined();
  expect(await git.trackedBy(cookbook)).toBeUndefined();
});
