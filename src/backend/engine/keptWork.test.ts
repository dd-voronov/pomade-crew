// Work the engine kept when its task ended without landing: Crew names it, brings all of it back on a branch, and deletes
// it for good.

import { chmodSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ApiHandler } from "pomade-kit/sdk";
import { describe, expect, test } from "vitest";

import type { BringBackAnswer, DeleteKeptAnswer, KeptItem, KeptWorkAnswer } from "../../engine/workApi.ts";
import { gitWorld } from "../git.fixture.ts";
import { setAccess } from "../projectAccess.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { killer } from "./killed.fixture.ts";
import { keptWorks } from "./keptWork.ts";

const TASK = "ab12cd34";
const REF = `refs/infinitary/kept/${TASK}`;

function world() {
  const root = realpathSync(tempFolder());
  const at = gitWorld(root);
  const { repo, run, commit } = at;
  mkdirSync(join(root, "plain"));
  const group = { id: "g-quiz", name: "Quiz", projects: [{ id: "p-quiz", name: "QuizLab", root: "quizlab" }, { id: "p-plain", name: "Plain", root: "plain" }] };
  /** As the engine leaves it: the task's commit, and the rest of its folder as one commit on top. */
  const keep = (task = TASK, text = "Not committed\n"): string => {
    run(["checkout", "-q", "-b", "crewmate"]);
    commit(repo, "timer.md", "Tick\n", "feat: add a timer");
    writeFileSync(join(repo, "quiz.md"), text);
    writeFileSync(join(repo, "new.md"), "Untracked\n");
    run(["add", "-A"]);
    run(["commit", "-qm", `keep work of task ${task}`]);
    const kept = run(["rev-parse", "HEAD"]);
    run(["update-ref", `refs/infinitary/kept/${task}`, kept]);
    run(["checkout", "-q", "main"]);
    run(["branch", "-qD", "crewmate"]);
    return kept;
  };
  /** What the engine says of the task beside its name. */
  const facts: { closedReason?: string; reviewOf?: string } = {};
  const env = { PATH: process.env.PATH ?? "", HOME: at.home, POMADE_HOME: at.home, POMADE_USER_DATA: join(root, "ud"), GIT_CONFIG_GLOBAL: join(at.home, "gitconfig") };
  const ask = (_: string, [task]: readonly unknown[]): Promise<unknown> => (task === TASK ? Promise.resolve({ key: "QUIZ-3", title: "Add a timer", ...facts }) : Promise.reject(new Error("Unknown task")));
  const told: string[] = [];
  /** Crew as it starts: it knows only what is on the disk. */
  const start = () => keptWorks({ workspace: root, changed: () => told.push("changed"), engineOf: (id) => (id === group.id ? { group, engine: { ask } } : undefined), git: at.git, env });
  let works = start();
  const call = async <T>(method: string, params: object): Promise<T> => (await (works.handlers[method] as ApiHandler)(params as never, { from: "pomade-crew" } as never)) as T;
  const kept = (params: object = {}) => call<KeptWorkAnswer>("work.kept", { groupId: group.id, ...params });
  const bringBack = (task = TASK, projectId = "p-quiz") => call<BringBackAnswer>("work.bringBack", { groupId: group.id, projectId, task });
  const deleteAll = async (...items: KeptItem[]) => (await call<DeleteKeptAnswer>("work.deleteKept", { groupId: group.id, items })).results.map(({ status }) => status);
  const deleteOne = async (commit: string, task = TASK, projectId = "p-quiz") => (await deleteAll({ projectId, task, commit }))[0];
  /** Every ref of the repository, the hidden ones too. */
  const refs = (): string[] => run(["for-each-ref", "--format=%(refname) %(objectname)"]).split("\n");
  const listed = async (params: object = {}) => (await kept(params)).kept.map(({ task }) => task);
  const restart = () => void (works = start());
  return { ...at, root, env, group, facts, keep, kept, listed, bringBack, deleteAll, deleteOne, refs, restart, tidy: () => works.tidy(group.id), told };
}

test("Crew says where kept work is, and brings back what was committed, not committed and untracked", async () => {
  const { keep, kept, bringBack, run } = world();
  expect(await kept()).toEqual({ kept: [], more: 0, unread: [] });
  const commit = keep();
  const [found] = (await kept()).kept;
  expect(found).toMatchObject({ projectId: "p-quiz", task: TASK, key: "QUIZ-3", title: "Add a timer", ref: REF, commit, back: null });
  expect(Math.abs((found?.keptAt ?? 0) - Date.now())).toBeLessThan(60_000);

  expect(await bringBack()).toEqual({ status: "done", branch: "crew-kept/QUIZ-3", commit, isNew: true });
  expect(["timer.md", "quiz.md", "new.md"].map((file) => run(["show", `crew-kept/QUIZ-3:${file}`]))).toEqual(["Tick", "Not committed", "Untracked"]);
  expect(run(["branch", "--show-current"])).toBe("main");
  expect(run(["status", "--porcelain"])).toBe("");
  expect((await kept({ task: TASK })).kept[0]?.back).toEqual({ branch: "crew-kept/QUIZ-3", isThere: true });
});

test("what was brought back is off the list for good, and its task still says where it is", async () => {
  const { keep, listed, kept, bringBack, restart, run, refs, told } = world();
  const commit = keep();
  keep("ff00ff00", "Another task\n");
  const before = refs();
  await bringBack();
  expect(await listed()).toEqual(["ff00ff00"]);
  // The hidden ref stays beside the branch: another task may start from it.
  expect(refs()).toEqual([`refs/heads/crew-kept/QUIZ-3 ${commit}`, ...before].sort());
  restart();
  expect(await listed()).toEqual(["ff00ff00"]);
  // The Owner is done with the branch.
  run(["branch", "-qD", "crew-kept/QUIZ-3"]);
  expect(await listed()).toEqual(["ff00ff00"]);
  expect((await kept({ task: TASK })).kept[0]?.back).toEqual({ branch: "crew-kept/QUIZ-3", isThere: false });
  told.length = 0;
  expect(await bringBack()).toMatchObject({ branch: "crew-kept/QUIZ-3", isNew: true });
  expect(told).toEqual(["changed"]);
  expect((await kept({ task: TASK })).kept[0]?.back).toEqual({ branch: "crew-kept/QUIZ-3", isThere: true });
});

test("a branch that was there with no note of it takes the work off the list as well, for good", async () => {
  const { keep, listed, run, restart } = world();
  run(["branch", "crew-kept/QUIZ-3", keep()]);
  expect(await listed()).toEqual([]);
  run(["branch", "-qD", "crew-kept/QUIZ-3"]);
  restart();
  expect(await listed()).toEqual([]);
});

describe("deleting for good", () => {
  test("takes that one hidden ref and nothing else, also when the engine makes it again at its next start", async () => {
    const { repo, keep, listed, bringBack, deleteOne, refs, restart, tidy, run, told } = world();
    const commit = keep();
    const other = keep("ff00ff00", "Another task\n");
    run(["tag", "mine", other]);
    run(["branch", "also-mine", commit]);
    writeFileSync(join(repo, "quiz.md"), "The Owner is writing\n");
    const [before, status] = [refs(), run(["status", "--porcelain"])];
    told.length = 0;
    expect(await deleteOne(commit)).toBe("deleted");
    const after = before.filter((line) => line !== `${REF} ${commit}`);
    expect(after).toHaveLength(before.length - 1);
    expect(refs()).toEqual(after);
    expect(run(["status", "--porcelain"])).toBe(status);
    expect(told).toEqual(["changed"]);
    expect(await listed()).toEqual(["ff00ff00"]);
    expect(await deleteOne(commit)).toBe("missing");

    run(["update-ref", REF, commit]);
    restart();
    expect(await listed()).toEqual(["ff00ff00"]);
    expect(await bringBack()).toEqual({ status: "missing" });
    await tidy();
    expect(refs()).toEqual(after);
  });

  test("leaves a branch it was brought back on, and work the task keeps later is another piece", async () => {
    const { keep, listed, bringBack, deleteOne, refs } = world();
    const commit = keep();
    await bringBack();
    expect(await deleteOne(commit)).toBe("deleted");
    expect(refs()).toContain(`refs/heads/crew-kept/QUIZ-3 ${commit}`);
    keep(TASK, "Another time\n");
    expect(await listed()).toEqual([TASK]);
  });

  test("a hidden ref that is a link to a branch goes, and the branch stays", async () => {
    const { deleteOne, refs, run } = world();
    const before = refs();
    run(["symbolic-ref", REF, "refs/heads/main"]);
    expect(await deleteOne(run(["rev-parse", "main"]))).toBe("deleted");
    expect(refs()).toEqual(before);
  });

  test("of several each is told by itself", async () => {
    const { keep, deleteAll, refs, told } = world();
    const [first, second] = [keep(), keep("ff00ff00", "Another task\n")];
    const at = (task: string, commit: string, projectId = "p-quiz") => ({ projectId, task, commit });
    expect(await deleteAll(at(TASK, first), at("00000000", first), at("ff00ff00", second), at(TASK, first, "p-plain"), at(TASK, first, "p-other"))).toEqual(["deleted", "missing", "deleted", "no-repository", "no-project"]);
    expect(refs().map((line) => line.split(" ")[0])).toEqual(["refs/heads/main"]);
    expect(told).toEqual(["changed"]);
  });

  test("what another process changed or took away in between stays as that left it", async () => {
    const { root, repo, env, keep, kept, deleteOne, refs, run } = world();
    const commit = keep();
    const newer = keep(TASK, "Another time\n");
    const before = refs();
    expect(await deleteOne(commit)).toBe("changed");
    // It changes after Crew has looked: a git in front of the real one does it as Crew's own begins.
    const real = env.PATH;
    const front = join(root, "front");
    mkdirSync(front);
    const inBetween = (does: string) => writeFileSync(join(front, "git"), `#!/bin/sh\nPATH="${real}"\ncase "$*" in *update-ref*-d*) git -C "${repo}" update-ref ${does};; esac\nexec git "$@"\n`, { mode: 0o755 });
    env.PATH = `${front}:${real}`;
    inBetween(`${REF} ${commit}`);
    expect(await deleteOne(newer)).toBe("changed");
    env.PATH = real;
    expect(refs()).toEqual(before.map((line) => (line.startsWith(REF) ? `${REF} ${commit}` : line)));
    expect((await kept()).kept).toMatchObject([{ commit, back: null }]);
    run(["update-ref", REF, newer]);
    expect((await kept()).kept).toMatchObject([{ commit: newer }]);
    env.PATH = `${front}:${real}`;
    inBetween(`-d ${REF}`);
    expect(await deleteOne(newer)).toBe("deleted");
  });

  test.each([["the ref itself", `${REF}.lock`, false], ["the packed refs", "packed-refs.lock", true]])("in a repository where %s is locked nothing is deleted, and it can be once that is over", async (_what, lock, packed) => {
    const { repo, keep, kept, deleteOne, refs, run, told } = world();
    const commit = keep();
    if (packed) run(["pack-refs", "--all"]);
    const before = refs();
    writeFileSync(join(repo, ".git", lock), "");
    expect(await deleteOne(commit)).toBe("locked");
    expect(refs()).toEqual(before);
    expect((await kept()).kept).toMatchObject([{ commit, back: null }]);
    expect(told).toEqual([]);
    rmSync(join(repo, ".git", lock));
    expect(await deleteOne(commit)).toBe("deleted");
  });

  test("git's own refusal leaves the work, also what was brought back", async () => {
    const { repo, keep, kept, bringBack, deleteOne, refs, run } = world();
    const commit = keep();
    await bringBack();
    run(["branch", "-qD", "crew-kept/QUIZ-3"]);
    const before = refs();
    const folder = join(repo, ".git/refs/infinitary/kept");
    chmodSync(folder, 0o555);
    expect(await deleteOne(commit)).toBe("failed");
    chmodSync(folder, 0o755);
    expect(refs()).toEqual(before);
    expect((await kept({ task: TASK })).kept).toMatchObject([{ back: { branch: "crew-kept/QUIZ-3", isThere: false } }]);
  });

  test("nothing is deleted in a project the crew may only read, nor in one whose folder is gone", async () => {
    const { root, git, group, repo, keep, kept, deleteOne, refs } = world();
    const commit = keep();
    const before = refs();
    const project = group.projects[0] as (typeof group.projects)[number];
    await setAccess({ workspace: root, git }, project, "read-only");
    expect(await deleteOne(commit)).toBe("read-only");
    await setAccess({ workspace: root, git }, project, "open");
    renameSync(repo, `${repo}-away`);
    expect(await deleteOne(commit)).toBe("no-repository");
    renameSync(`${repo}-away`, repo);
    expect(refs()).toEqual(before);
    expect((await kept()).kept).toHaveLength(1);
  });

  test("takes only what `work.kept` names", async () => {
    const { keep, deleteOne } = world();
    const commit = keep();
    await expect(deleteOne(commit, "../../heads/main")).rejects.toThrow("as `work.kept` names them");
    await expect(deleteOne("HEAD")).rejects.toThrow("as `work.kept` names them");
  });
});

test.each([{ closedReason: "merged" }, { closedReason: "landed" }, { closedReason: "finished", reviewOf: "cd34ab12" }])("what landed, and what a review read, is not among it, unless files were never committed: %o", async (how) => {
  const { keep, kept, facts, run } = world();
  Object.assign(facts, how);
  const commit = keep();
  expect((await kept()).kept).toMatchObject([{ commit }]);
  run(["update-ref", REF, run(["commit-tree", `${commit}^^{tree}`, "-p", `${commit}^`, "-m", "keep work"])]);
  expect((await kept()).kept).toEqual([]);
  Object.assign(facts, { closedReason: "discarded", reviewOf: null });
  expect((await kept()).kept).toHaveLength(1);
});

test("asked again, also after more was committed there, it is the same branch; other work of the task gets another", async () => {
  const { keep, bringBack, run, commit, repo, told } = world();
  keep();
  const [first, second] = await Promise.all([bringBack(), bringBack()]);
  expect([first, second].map((each) => each.status === "done" && [each.branch, each.isNew])).toEqual([["crew-kept/QUIZ-3", true], ["crew-kept/QUIZ-3", false]]);
  // The screens are told of the new branch, once.
  expect(told).toEqual(["changed"]);
  run(["checkout", "-q", "crew-kept/QUIZ-3"]);
  const mine = commit(repo, "mine.md", "Mine\n");
  run(["checkout", "-q", "main"]);
  expect(await bringBack()).toMatchObject({ branch: "crew-kept/QUIZ-3", isNew: false });
  keep(TASK, "Another time\n");
  expect(await bringBack()).toMatchObject({ branch: "crew-kept/QUIZ-3-2", isNew: true });
  expect(run(["rev-parse", "crew-kept/QUIZ-3"])).toBe(mine);
});

test("a task no engine knows is named by its id; what is not there is missing, and a project of another group is refused", async () => {
  const { keep, kept, bringBack } = world();
  keep("ff00ff00");
  expect((await kept({ projectId: "p-quiz" })).kept[0]).toMatchObject({ key: null, title: null });
  expect(await bringBack("ff00ff00")).toMatchObject({ branch: "crew-kept/ff00ff00" });
  expect(await bringBack("00000000")).toEqual({ status: "missing" });
  expect(await bringBack(TASK, "p-plain")).toEqual({ status: "missing" });
  await expect(kept({ projectId: "p-other" })).rejects.toThrow("has no project");
  await expect(kept({ groupId: "g-other" })).rejects.toThrow("No engine runs");
});

test("what is kept of one task alone", async () => {
  const { keep, kept } = world();
  keep();
  keep("ff00ff00");
  expect((await kept()).kept).toHaveLength(2);
  expect((await kept({ projectId: "p-quiz", task: TASK })).kept.map(({ task }) => task)).toEqual([TASK]);
  expect(await kept({ task: "00000000" })).toEqual({ kept: [], more: 0, unread: [] });
});

test("a project that cannot be looked at is named, with the reason", async () => {
  const { root, group } = world();
  const { handlers } = keptWorks({ workspace: root, engineOf: () => ({ group, engine: { ask: () => Promise.resolve({}) } }), git: { repoProblem: () => Promise.reject(new Error("git could not look")) } });
  const answer = (await handlers["work.kept"]?.({ groupId: group.id, projectId: "p-quiz" }, { from: "pomade-crew" } as never)) as unknown as KeptWorkAnswer;
  expect(answer).toEqual({ kept: [], more: 0, unread: [{ projectId: "p-quiz", reason: "git could not look" }] });
});

describe("killed for real after each run of git", () => {
  test("bringing back: the next try makes the one branch, and the kept work is there all the time", { timeout: 60_000 }, () => {
    const { root, env, group, keep, run } = world();
    const commit = keep();
    const { run: child } = killer(root, env);
    const args = { workspace: root, group, params: { groupId: group.id, projectId: "p-quiz", task: TASK } };
    const whole = child("bringBack", args);
    expect(whole.said).toContain('"isNew":true');
    expect(whole.runs.length).toBeGreaterThan(3);
    for (let after = 1; after <= whole.runs.length; after++) {
      run(["update-ref", "-d", "refs/heads/crew-kept/QUIZ-3"]);
      expect(child("bringBack", args, after).ended).toBe(false);
      expect(run(["rev-parse", REF])).toBe(commit);
      expect(child("bringBack", args).said).toContain('"status":"done"');
      expect(run(["for-each-ref", "--format=%(refname) %(objectname)", "refs/heads/crew-kept/"])).toBe(`refs/heads/crew-kept/QUIZ-3 ${commit}`);
    }
  });

  test("deleting: the work is there whole or gone, and nothing else is touched", { timeout: 60_000 }, async () => {
    const { root, env, group, keep, listed, tidy, refs, run } = world();
    const commit = keep();
    keep("ff00ff00", "Another task\n");
    const before = refs();
    const without = before.filter((line) => !line.startsWith(`${REF} `));
    const { run: child } = killer(root, env);
    const args = { workspace: root, group, params: { groupId: group.id, items: [{ projectId: "p-quiz", task: TASK, commit }] } };
    const runs = child("deleteKept", args).runs.length;
    expect(refs()).toEqual(without);
    for (let after = 1; after <= runs; after++) {
      rmSync(join(root, "Apps/pomade-crew/kept-work"), { recursive: true, force: true });
      run(["update-ref", REF, commit]);
      expect(child("deleteKept", args, after).ended).toBe(false);
      const isListed = (await listed()).includes(TASK);
      expect(refs().includes(`${REF} ${commit}`)).toBe(isListed);
      await tidy();
      expect(refs()).toEqual(isListed ? before : without);
    }
  });
});
