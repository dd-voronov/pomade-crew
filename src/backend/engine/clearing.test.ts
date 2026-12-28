// Copies of private files do not get into what the engine's crewmates deliver, on a real repository.

import { mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { describe, expect, test } from "vitest";

import { gitWorld } from "../git.fixture.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { clearedLanding, engineClearing } from "./clearing.ts";
import { killer } from "./killed.fixture.ts";
import { engineLanding } from "./landing.ts";
import { leftOutWork } from "./leftOutWork.ts";

const TASK = "ab12cd34";
const BRANCH = "fm/task-timer";
const note = (about: string): string => Array.from({ length: 20 }, (_, at) => `Line ${at} of the note on ${about}.\n`).join("");

async function world() {
  const root = realpathSync(tempFolder());
  const at = gitWorld(root);
  const { repo, run } = at;
  const { worktree } = await at.branch(BRANCH, "timer.md");
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  // The project's git leaves its private folder out, as each of the workspace's does.
  write(join(repo, ".git/info/exclude"), "/private/\n");
  write(join(repo, "private/plan.md"), note("the plan"));
  mkdirSync(join(root, "Apps/pomade-crew"), { recursive: true });
  const commit = (changed: Record<string, string | null>, message = "feat: work"): string => {
    for (const [path, text] of Object.entries(changed))
      if (text === null) rmSync(join(worktree, path));
      else write(join(worktree, path), text);
    run(["add", "-A"], worktree);
    run(["commit", "-qm", message], worktree);
    return run(["rev-parse", "HEAD"], worktree);
  };
  const state = join(root, "left-out");
  const start = () => engineClearing({ state, workspace: root, git: at.git });
  const work = { taskId: TASK, repoDir: repo, worktreeDir: worktree, branch: BRANCH, published: false };
  const head = (): string => run(["rev-parse", BRANCH]);
  const files = (): string[] => run(["ls-tree", "-r", "--name-only", BRANCH]).split("\n");
  const env = { PATH: process.env.PATH ?? "", HOME: at.home, POMADE_HOME: at.home, POMADE_USER_DATA: join(root, "ud"), GIT_CONFIG_GLOBAL: join(at.home, "gitconfig") };
  return { ...at, root, state, worktree, write, commit, start, work, head, files, env };
}

test("a copy is taken out before a version is fixed, its crewmate is told, and the rest stays", async () => {
  const { start, commit, work, head, files, run, worktree } = await world();
  const before = commit({ "docs/plan.md": note("the plan"), "sound.md": "Tock\n" });
  const clearing = start();
  const words = await clearing.clear(work);
  expect(words).toContain("- docs/plan.md, a copy of");
  expect(files()).toEqual(["quiz.md", "sound.md", "timer.md"]);
  expect(run(["rev-parse", `${BRANCH}^`])).toBe(before);
  expect(run(["status", "--porcelain"], worktree)).toBe("");
  expect(clearing.leftOut(TASK)).toMatchObject([{ path: "docs/plan.md", same: true }]);
  // Asked again, by a Crew that started anew too, nothing more is committed.
  const once = head();
  expect(await clearing.clear(work)).toBe(words);
  expect(await start().clear(work)).toBe(words);
  expect(head()).toBe(once);
});

test("a branch with none is left as it is, also with work not committed yet", async () => {
  const { start, work, head, write, worktree } = await world();
  const before = head();
  write(join(worktree, "half.md"), "Half\n");
  expect(await start().clear(work)).toBeUndefined();
  expect(head()).toBe(before);
});

test("with a copy and work not committed, nothing is shown and the reason is said", async () => {
  const { start, commit, work, head, write, worktree } = await world();
  const before = commit({ "docs/plan.md": note("the plan") });
  write(join(worktree, "half.md"), "Half\n");
  await expect(start().clear(work)).rejects.toThrow(/uncommitted work: half\.md\. Commit what belongs to the change, move every other file out/);
  expect(head()).toBe(before);
});

test("where the private files cannot be read, nothing goes on unchecked", async () => {
  const { start, root, work, write } = await world();
  write(join(root, "Knowledge"), "a file");
  await expect(start().clear(work)).rejects.toThrow("could not check the branch");
});

test("the worktrees of the engines are no private files", async () => {
  const { start, root, commit, work, head, write } = await world();
  write(join(root, "Apps/pomade-crew/engine/g-quiz/.pomade/worktrees/tasks/ab/guide.md"), note("the guide"));
  const before = commit({ "guide.md": note("the guide") });
  expect(await start().clear(work)).toBeUndefined();
  expect(head()).toBe(before);
});

test("the landing refuses a copy nobody took out, and lands one the Owner put back", async () => {
  const { start, state, root, repo, commit, work, run, head, git } = await world();
  const clearing = start();
  const landing = clearedLanding(engineLanding({ state: join(root, "landings"), say: () => undefined, git, busyMs: 1500 }), clearing);
  const asked = (version: string) => ({ repoDir: repo, branch: BRANCH, into: "main", head: version, title: "Add a timer" });
  const dirty = commit({ "docs/plan.md": note("the plan") });
  const main = run(["rev-parse", "main"]);
  await expect(landing.land(asked(dirty))).rejects.toThrow("copies of private files, which do not land: docs/plan.md");
  expect(run(["rev-parse", "main"])).toBe(main);

  await clearing.clear(work);
  const [file] = clearing.leftOut(TASK);
  expect(clearing.putBack(TASK, [{ path: "docs/plan.md", hash: "0".repeat(40) }])).toEqual([]);
  expect(clearing.putBack(TASK, [{ path: "docs/plan.md", hash: file?.hash ?? "" }])).toHaveLength(1);
  // The word outlives a stop; the file comes with the next version, once.
  const again = engineClearing({ state, workspace: root, git });
  expect(await again.clear(work)).toContain("Put back on the captain's word: docs/plan.md");
  expect(run(["show", `${BRANCH}:docs/plan.md`])).toContain("the note on the plan");
  const back = head();
  expect(await again.clear(work)).toBeDefined();
  expect(head()).toBe(back);
  expect(await clearing.refusal(asked(back))).toBeUndefined();
});

describe("the Owner's word for a file", () => {
  const chosen = async () => {
    const at = await world();
    at.commit({ "docs/plan.md": note("the plan") });
    const clearing = at.start();
    await clearing.clear(at.work);
    const files = clearing.leftOut(TASK).map(({ path, hash }) => ({ path, hash }));
    const shown = () => clearing.leftOut(TASK).map(({ back, waits }) => ({ back, waits }));
    return { ...at, clearing, files, shown };
  };

  test("waits for the next version both ways, and is told by the card meanwhile", async () => {
    const { clearing, files, shown, work, files: there } = await chosen();
    expect(shown()).toEqual([{ back: false, waits: false }]);
    expect(clearing.putBack(TASK, files)).toHaveLength(1);
    expect(shown()).toEqual([{ back: true, waits: true }]);
    await clearing.clear(work);
    expect(shown()).toEqual([{ back: true, waits: false }]);
    // At once after a look: it is taken out all the same.
    expect(clearing.leaveOut(TASK, there)).toHaveLength(1);
    expect(shown()).toEqual([{ back: false, waits: true }]);
    expect(await clearing.clear(work)).toContain("- docs/plan.md, a copy of");
    expect(shown()).toEqual([{ back: false, waits: false }]);
    expect(clearing.leftOut(TASK)).toMatchObject([{ path: "docs/plan.md", same: true }]);
  });

  test("taken back before the next version leaves the branch as it is", async () => {
    const { clearing, files, shown, work, head } = await chosen();
    const before = head();
    clearing.putBack(TASK, files);
    clearing.leaveOut(TASK, files);
    expect(shown()).toEqual([{ back: false, waits: false }]);
    await clearing.clear(work);
    expect(head()).toBe(before);
    clearing.putBack(TASK, files);
    await clearing.clear(work);
    const later = head();
    clearing.leaveOut(TASK, files);
    clearing.putBack(TASK, files);
    expect(shown()).toEqual([{ back: true, waits: false }]);
    await clearing.clear(work);
    expect(head()).toBe(later);
  });

  test("given while Crew looks through the branch is not lost", async () => {
    const { clearing, files, shown, work, commit } = await chosen();
    commit({ "sound.md": "Tock\n" });
    const looking = clearing.clear(work);
    clearing.putBack(TASK, files);
    await looking;
    await clearing.clear(work);
    expect(shown()).toEqual([{ back: true, waits: false }]);
  });

  test("is not named any more once the crewmate dropped the file itself, or it is on main", async () => {
    const { clearing, files, shown, work, commit, run, repo } = await chosen();
    clearing.putBack(TASK, files);
    await clearing.clear(work);
    run(["merge", "-q", "--ff-only", BRANCH], repo);
    commit({ "sound.md": "Tock\n" });
    await clearing.clear(work);
    expect(shown()).toEqual([]);
  });

  test("taken back is over when the crewmate removed the file first", async () => {
    const { clearing, files, shown, work, commit } = await chosen();
    clearing.putBack(TASK, files);
    await clearing.clear(work);
    clearing.leaveOut(TASK, files);
    commit({ "docs/plan.md": null });
    await clearing.clear(work);
    expect(shown()).toEqual([{ back: false, waits: false }]);
  });
});

describe("a branch that is sent where the project lives", () => {
  test("has no copy in an earlier commit either; what was sent before stays as it is", async () => {
    const { start, commit, work, run, root, repo, files, worktree } = await world();
    const remote = join(root, "remote.git");
    run(["init", "-q", "--bare", remote]);
    run(["remote", "add", "origin", remote], repo);
    run(["push", "-q", "origin", "main", BRANCH], repo);
    const sent = run(["rev-parse", BRANCH]);
    commit({ "docs/plan.md": note("the plan"), "sound.md": "Tock\n" }, "feat: add a sound");
    commit({ "docs/plan.md": null }, "fix: take the plan out");
    await start().clear({ ...work, published: true });
    expect(run(["log", "--format=%P", "-1", BRANCH])).toBe(sent);
    expect(run(["log", "--format=%B", "-1", BRANCH])).toBe("feat: add a sound\n\n- fix: take the plan out");
    expect(run(["log", "--format=%H", BRANCH, "--", "docs/plan.md"])).toBe("");
    expect(files()).toEqual(["quiz.md", "sound.md", "timer.md"]);
    expect(run(["status", "--porcelain"], worktree)).toBe("");
  });

  test("without one keeps its commits", async () => {
    const { start, commit, work, head } = await world();
    commit({ "sound.md": "Tock\n" });
    const before = commit({ "sound.md": "Tick\n" });
    await start().clear({ ...work, published: true });
    expect(head()).toBe(before);
  });
});

test.each(["all", "alone"] as const)("killed for real after each run of git (%s): the next try ends the same", async (how) => {
  const { root, env, state, work, commit, run, files, worktree, head } = await world();
  const before = commit({ "docs/plan.md": note("the plan"), "sound.md": "Tock\n" });
  const { run: child } = killer(root, env);
  const args = { state, workspace: root, branchWork: work };
  const whole = child("clear", args);
  expect(whole.ended, whole.said).toBe(true);
  const after = head();
  for (let at = 1; at <= whole.runs.length; at += 1) {
    run(["reset", "-q", "--hard", before], worktree);
    rmSync(state, { recursive: true, force: true });
    child("clear", args, at, how);
    rmSync(join(run(["rev-parse", "--absolute-git-dir"], worktree), "index.lock"), { force: true });
    const next = child("clear", args);
    expect(next.ended, `${whole.runs[at - 1]}: ${next.said}`).toBe(true);
    expect(head(), whole.runs[at - 1]).toBe(after);
    expect(files()).toEqual(["quiz.md", "sound.md", "timer.md"]);
    expect(run(["status", "--porcelain"], worktree)).toBe("");
  }
}, 120_000);

test("the screen reads what is out, and the Owner's word goes to the crewmate once it is written down", async () => {
  const { start, commit, work } = await world();
  commit({ "docs/plan.md": note("the plan") });
  const clearing = start();
  await clearing.clear(work);
  const asked: unknown[] = [];
  const engine = { ask: (...all: unknown[]) => (asked.push(all), Promise.resolve({ ok: true })) };
  const changed: string[] = [];
  const { handlers } = leftOutWork({ engineOf: (id) => (id === "g-quiz" ? { engine, clearing } : undefined), changed: (id) => void changed.push(id) });
  const call = (method: string, params: object) => handlers[method]?.(params as never, { from: "pomade-crew" } as never) as Promise<{ files: { path: string; hash: string }[]; told?: boolean }>;
  const { files } = await call("work.leftOut", { groupId: "g-quiz", task: TASK });
  expect(files).toEqual([{ path: "docs/plan.md", hash: expect.any(String), original: "quizlab/private/plan.md", same: true, back: false, waits: false }]);
  const chosen = files.map(({ path, hash }) => ({ path, hash }));
  expect(await call("work.putBack", { groupId: "g-quiz", task: TASK, files: chosen })).toEqual({ files: chosen, told: true });
  expect(asked).toEqual([["inf:task:steer", [TASK, expect.stringContaining("- docs/plan.md")]]]);
  expect(await call("work.leftOut", { groupId: "g-quiz", task: TASK })).toMatchObject({ files: [{ path: "docs/plan.md", back: true, waits: true }] });
  // The same press again finds nothing to do, and asks the crewmate nothing.
  expect(await call("work.putBack", { groupId: "g-quiz", task: TASK, files: chosen })).toEqual({ files: [], told: false });
  expect(await call("work.leaveOut", { groupId: "g-quiz", task: TASK, files: chosen })).toEqual({ files: chosen, told: true });
  expect(asked.slice(1)).toEqual([["inf:task:steer", [TASK, expect.stringContaining("not want these copies")]]]);
  expect(changed).toEqual(["g-quiz", "g-quiz"]);
  await expect(call("work.putBack", { groupId: "g-quiz", task: TASK, files: [] })).rejects.toThrow("Give the `files`");
});

test("work of a team lead's crew is compared with the lead's branch, and brings it no earlier commit with a copy", async () => {
  const { start, commit, work, run, worktree, repo, head } = await world();
  // The lead's branch is ahead of main by what it was let have.
  run(["branch", "fm/lead", "main"]);
  const lead = join(worktree, "..", "lead");
  run(["worktree", "add", "-q", lead, "fm/lead"]);
  writeFileSync(join(lead, "plan.md"), note("the plan"));
  run(["add", "-A"], lead);
  run(["commit", "-qm", "docs: plan"], lead);
  run(["merge", "-q", "--no-edit", "fm/lead"], worktree);
  writeFileSync(join(repo, "private/fees.md"), note("the fees"));
  commit({ "docs/fees.md": note("the fees"), "sound.md": "Tock\n" });
  const clearing = start();
  const words = await clearing.clear({ ...work, into: "fm/lead" });
  expect(words).toContain("docs/fees.md");
  expect(words).not.toContain("plan.md");
  expect(run(["log", "--format=%H", `fm/lead..${head()}`, "--", "docs/fees.md"])).toBe("");
  expect(run(["merge-base", "fm/lead", head()])).toBe(run(["rev-parse", "fm/lead"]));
  expect(run(["ls-tree", "-r", "--name-only", head()]).split("\n")).toEqual(["plan.md", "quiz.md", "sound.md", "timer.md"]);
});

test("what the Owner put back on a crewmate's branch stays on its lead's, until they take that back there", async () => {
  const { start, commit, work, run, worktree, head } = await world();
  run(["branch", "fm/lead", "main"]);
  const lead = join(worktree, "..", "lead");
  run(["worktree", "add", "-q", lead, "fm/lead"]);
  const leads = { ...work, taskId: "lead", worktreeDir: lead, branch: "fm/lead" };
  const onLead = (): string[] => run(["ls-tree", "-r", "--name-only", "fm/lead"]).split("\n");
  commit({ "docs/plan.md": note("the plan"), "sound.md": "Tock\n" });
  const clearing = start();
  const crews = { ...work, into: "fm/lead" };
  await clearing.clear(crews);
  const [file] = clearing.leftOut(TASK);
  if (!file) throw new Error("nothing was left out");
  clearing.putBack(TASK, [file]);
  await clearing.clear(crews);
  run(["merge", "-q", "--no-edit", head()], lead);
  expect(await clearing.clear(leads)).toBeUndefined();
  expect(onLead()).toContain("docs/plan.md");
  const land = { repoDir: work.repoDir, branch: "fm/lead", head: run(["rev-parse", "fm/lead"]) };
  expect(await clearing.refusal(land)).toBeUndefined();
  // The lead's own card shows it as the Owner's choice, and their word there holds.
  const [shown] = clearing.leftOut("lead");
  expect(shown).toMatchObject({ path: "docs/plan.md", back: true });
  if (shown) clearing.leaveOut("lead", [shown]);
  await start().clear(leads);
  expect(onLead()).not.toContain("docs/plan.md");
  await start().clear(leads);
  expect(clearing.leftOut("lead")).toMatchObject([{ path: "docs/plan.md", back: false }]);
});

test("a branch that a crew stands on keeps its commits, and says so before it is sent", async () => {
  const { start, commit, work, head } = await world();
  commit({ "docs/plan.md": note("the plan") });
  await expect(start().clear({ ...work, published: true, hasCrew: true })).rejects.toThrow("Merge or close your crew's open work first");
  const cleared = head();
  // With its crew closed it goes as any other.
  await start().clear({ ...work, published: true });
  expect(head()).not.toBe(cleared);
});
