// The engine's work on main as one commit, on a real repository, with the landing cut off at every step.

import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import type { EngineWork } from "../../engine/contract.ts";
import { BUILT_POMADE_GIT, type GitWorld, gitWorld } from "../git.fixture.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { killer } from "./killed.fixture.ts";
import { engineLanding } from "./landing.ts";

const TIMER = "fm/task-timer";
const STORY = "feat: add a timer\n\nA question closes after 30 seconds.";

async function world() {
  const root = tempFolder();
  const at = gitWorld(root);
  const { repo, run, commit } = at;
  const { worktree } = await at.branch(TIMER, "timer.md");
  const head = commit(worktree, "sound.md", "Tock\n", "feat: add a sound");
  const from = run(["rev-parse", "main"]);
  const state = join(root, "landings");
  const said: string[] = [];
  /** As Crew has it after a start; `merge` stands in for a `pomade-git` that is cut off. */
  const start = (merge: GitWorld["git"]["merge"] = at.git.merge) => engineLanding({ state, say: (words) => said.push(words), git: { ...at.git, merge }, busyMs: 1500 });
  const work: EngineWork = { repoDir: repo, branch: TIMER, into: "main", head, title: "Add a timer", message: STORY };
  const count = (): number => Number(run(["rev-list", "--count", "main"]));
  const notes = (): string[] => (existsSync(state) ? readdirSync(state) : []);
  const env = { PATH: process.env.PATH ?? "", HOME: at.home, POMADE_HOME: at.home, POMADE_USER_DATA: join(root, "ud"), GIT_CONFIG_GLOBAL: join(at.home, "gitconfig") };
  return { ...at, root, env, worktree, head, from, state, said, start, work, count, notes };
}

const CUT = "Crew ended here";
const cut = (): never => {
  throw new Error(CUT);
};

test("work lands as one commit with the story's words, and is known to be on main when its branch is gone", async () => {
  const { start, work, run, count, notes, head, from, repo } = await world();
  const landing = start();
  expect(await landing.landed(repo)).toEqual([]);
  const landed = await landing.land(work);
  expect(landed).toEqual({ sha: run(["rev-parse", "main"]), from });
  expect(count()).toBe(2);
  expect(run(["log", "-1", "--format=%P", "main"])).toBe(from);
  expect(run(["log", "-1", "--format=%B", "main"])).toBe(STORY);
  expect(run(["show", "main:sound.md"])).toBe("Tock");
  expect(notes()).toEqual([]);

  // Asked again it lands nothing.
  expect(await landing.land(work)).toEqual(landed);
  expect(count()).toBe(2);

  run(["worktree", "remove", "--force", run(["worktree", "list", "--porcelain"]).split("\n\n")[1]?.split("\n")[0]?.slice(9) ?? ""]);
  run(["branch", "-D", TIMER]);
  rmSync(join(repo, ".git/pomade-landings.json"), { force: true });
  expect(await start().landed(repo)).toEqual([{ head, ...landed }]);

  // Main went back: it is on it no more.
  run(["reset", "-q", "--hard", from]);
  expect(await start().landed(repo)).toEqual([]);
});

test("without a story the message is Crew's: the title over the commits' subjects", async () => {
  const { start, work, run } = await world();
  const { message: _message, ...untold } = work;
  await start().land(untold);
  expect(run(["log", "-1", "--format=%B", "main"])).toBe("Add a timer\n\n- feat: write timer.md\n- feat: add a sound");
});

describe("cut off, and started again", () => {
  test("before pomade-git did anything: not landed, and the next try lands it", async () => {
    const { start, work, count, notes, said, repo } = await world();
    await expect(start(cut).land(work)).rejects.toThrow(CUT);
    expect(notes()).toHaveLength(1);
    const again = start();
    await again.land(work);
    expect(count()).toBe(2);
    expect(notes()).toEqual([]);
    expect(said.join()).toContain("it did not land");
    expect(await again.landed(repo)).toHaveLength(1);
  });

  test.each([
    ["while the merge is open", false],
    ["between the end of the merge and its commit", true],
  ])("%s: main's files are put back, and the next try lands it once", async (_when, quit) => {
    const { start, work, run, count, from, notes } = await world();
    const half = (): never => {
      run(["merge", "-q", "--no-ff", "--no-commit", TIMER]);
      if (quit) run(["merge", "--quit"]);
      return cut();
    };
    await expect(start(half).land(work)).rejects.toThrow(CUT);
    expect(run(["status", "--porcelain"])).not.toBe("");

    const again = start();
    await expect(again.land({ ...work, head: from })).rejects.toThrow("no longer at");
    expect(run(["status", "--porcelain"])).toBe("");
    expect(run(["rev-parse", "main"])).toBe(from);
    expect(notes()).toEqual([]);

    await again.land(work);
    expect(count()).toBe(2);
    expect(run(["status", "--porcelain"])).toBe("");
  });

  test("after the commit and before anybody wrote it down: it landed, once, also with main moved on since", async () => {
    const { start, work, run, count, repo, commit, from, head } = await world();
    const unwritten = (): never => {
      run(["merge", "-q", "--no-ff", "--no-commit", TIMER]);
      run(["merge", "--quit"]);
      run(["commit", "-qm", STORY]);
      return cut();
    };
    await expect(start(unwritten).land(work)).rejects.toThrow(CUT);
    const sha = run(["rev-parse", "main"]);
    commit(repo, "draft.md", "Draft\n");
    const again = start();
    // The first question after the start has the answer already.
    expect(await again.landed(repo)).toEqual([{ head, sha, from }]);
    expect(await again.land(work)).toEqual({ sha, from });
    expect(count()).toBe(3);
  });

  test("after pomade-git ended: it landed, once, though nobody asks again", async () => {
    const { start, work, git, count, notes, repo } = await world();
    const unheard: GitWorld["git"]["merge"] = async (...asked) => {
      await git.merge(...asked);
      return cut();
    };
    await expect(start(unheard).land(work)).rejects.toThrow(CUT);
    const again = start();
    expect(await again.landed(repo)).toHaveLength(1);
    expect(notes()).toEqual([]);
    expect(count()).toBe(2);
  });

  test("pomade-git still at it: the landing waits for its end", async () => {
    const { start, work, repo, count, notes } = await world();
    await expect(start(cut).land(work)).rejects.toThrow(CUT);
    const lock = join(repo, ".git/pomade-operation.lock");
    writeFileSync(lock, JSON.stringify({ pid: process.pid, title: "merge", at: Date.now() }));
    const again = start();
    await expect(again.land(work)).rejects.toThrow("Another Git operation is running");
    expect(notes()).toHaveLength(1);
    rmSync(lock);
    await again.land(work);
    expect(count()).toBe(2);
  });

  test("somebody changed the half-merged files: they are left alone, and the reason says where to look", async () => {
    const { start, work, run, repo, notes } = await world();
    const half = (): never => {
      run(["merge", "-q", "--no-ff", "--no-commit", TIMER]);
      return cut();
    };
    await expect(start(half).land(work)).rejects.toThrow(CUT);
    writeFileSync(join(repo, "timer.md"), "Mine\n");
    await expect(start().land(work)).rejects.toThrow("A merge of this work was cut off");
    expect(run(["diff", "--name-only"])).toBe("timer.md");
    expect(notes()).toHaveLength(1);
  });
});

describe("killed for real after each run of git", () => {
  test.each(["all", "alone"] as const)("%s: the next start lands it once, and main's files are whole", { timeout: 180_000 }, async (how) => {
    const { root, env, work, run, count, from, head, state, repo } = await world();
    const { run: child } = killer(root, env);
    const whole = child("land", { state, work });
    expect(whole.said).toContain('"sha"');
    const steps: string[] = [];
    for (let after = 1; ; after++) {
      // As before the landing, but for the notes.
      run(["update-ref", "-d", `refs/pomade-crew/landed/${run(["rev-parse", "main"])}/${head}`]);
      run(["reset", "-q", "--hard", from]);
      rmSync(join(repo, ".git/pomade-landings.json"), { force: true });
      rmSync(state, { recursive: true, force: true });
      const cut = child("land", { state, work }, after, how);
      // It came to its end before that many runs: every step was one to be killed after.
      if (cut.ended) break;
      const step = `after ${after}, ${cut.runs[after - 1]}`;
      steps.push(step);
      expect(run(["rev-parse", TIMER]), step).toBe(head);
      const again = child("land", { state, work });
      expect(again.ended, `${step}: ${again.said}`).toBe(true);
      expect([count(), run(["status", "--porcelain"]), run(["show", "main:sound.md"])], step).toEqual([2, "", "Tock"]);
      expect(run(["for-each-ref", "refs/pomade-crew/landed"]).split("\n"), step).toHaveLength(1);
    }
    expect(steps.some((step) => / commit /.test(step)), steps.join("\n")).toBe(true);
  });
});

describe("work that can't land leaves everything as it was", () => {
  const nothingMoved = ({ run, notes, from }: { run: GitWorld["run"]; notes: () => string[]; from: string }) => {
    expect(run(["rev-parse", "main"])).toBe(from);
    expect(run(["for-each-ref", "refs/pomade-crew"])).toBe("");
    expect(notes()).toEqual([]);
  };

  // Both refusals open with the words `plainProblem` of the engine knows them by.
  test("a conflict names the files, before main's folder is touched", async () => {
    const at = await world();
    const { start, work, repo, commit, run } = at;
    const from = commit(repo, "timer.md", "Other\n");
    await expect(start(cut).land(work)).rejects.toThrow(/hit a conflict; resolve it manually\. Both changed the same lines of timer\.md\.$/);
    expect(run(["status", "--porcelain"])).toBe("");
    nothingMoved({ ...at, from });
  });

  test("the Owner's own changes on main, staged ones that are the branch's too, stay", async () => {
    const at = await world();
    const { start, work, run } = at;
    run(["merge", "-q", "--squash", TIMER]);
    await expect(start().land(work)).rejects.toThrow(/^The repository has uncommitted changes on main/);
    expect(run(["diff", "--cached", "--name-only"])).toBe("sound.md\ntimer.md");
  });

  test.skipIf(BUILT_POMADE_GIT)("an agent at work in the project", async () => {
    const at = await world();
    const { start, work, home } = at;
    writeFileSync(join(home, "agent-at-work"), "nora-agent");
    await expect(start().land(work)).rejects.toThrow("An agent is at work");
    nothingMoved(at);
  });

  test("another branch than main, and a branch that moved", async () => {
    const at = await world();
    const { start, work, worktree, commit } = at;
    await expect(start().land({ ...work, into: "next" })).rejects.toThrow("Crew lands work on main alone, not on next.");
    commit(worktree, "late.md", "Late\n");
    await expect(start().land(work)).rejects.toThrow("is no longer at");
    nothingMoved(at);
  });
});

test("work somebody squashed onto main by hand lands nothing more", async () => {
  const { start, work, run, count, repo, head } = await world();
  run(["merge", "-q", "--squash", TIMER]);
  run(["commit", "-qm", "By hand"]);
  const sha = run(["rev-parse", "main"]);
  const landing = start();
  expect(await landing.land(work)).toEqual({ sha, from: sha });
  expect(count()).toBe(2);
  expect((await landing.landed(repo)).map((each) => each.head)).toEqual([head]);
});

test("two landings of one project come one after the other", async () => {
  const { start, work, branch, count, repo } = await world();
  const other = await branch("fm/task-score", "score.md");
  const landing = start();
  await Promise.all([landing.land(work), landing.land({ repoDir: repo, branch: "fm/task-score", into: "main", head: other.tip, message: "feat: add a score" })]);
  expect(count()).toBe(3);
  expect(await landing.landed(repo)).toHaveLength(2);
});
