// Work the engine kept when its task ended without landing: Crew names it and brings all of it back on a branch.

import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ApiHandler } from "pomade-kit/sdk";
import { describe, expect, test } from "vitest";

import type { BringBackAnswer, KeptWorkAnswer } from "../../engine/workApi.ts";
import { gitWorld } from "../git.fixture.ts";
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
  const { handlers } = keptWorks({ workspace: root, changed: () => told.push("changed"), engineOf: (id) => (id === group.id ? { group, engine: { ask } } : undefined), git: at.git, env });
  const call = async <T>(method: string, params: object): Promise<T> => (await (handlers[method] as ApiHandler)(params as never, { from: "pomade-crew" } as never)) as T;
  const kept = (params: object = {}) => call<KeptWorkAnswer>("work.kept", { groupId: group.id, ...params });
  const bringBack = (task = TASK, projectId = "p-quiz") => call<BringBackAnswer>("work.bringBack", { groupId: group.id, projectId, task });
  return { ...at, root, env, group, facts, keep, kept, bringBack, told };
}

test("Crew says where kept work is, and brings back what was committed, not committed and untracked", async () => {
  const { keep, kept, bringBack, run } = world();
  expect(await kept()).toEqual({ kept: [], more: 0, unread: [] });
  const commit = keep();
  const [found] = (await kept()).kept;
  expect(found).toMatchObject({ projectId: "p-quiz", task: TASK, key: "QUIZ-3", title: "Add a timer", ref: REF, commit, branch: null });
  expect(Math.abs((found?.keptAt ?? 0) - Date.now())).toBeLessThan(60_000);

  expect(await bringBack()).toEqual({ status: "done", branch: "crew-kept/QUIZ-3", commit, isNew: true });
  expect(["timer.md", "quiz.md", "new.md"].map((file) => run(["show", `crew-kept/QUIZ-3:${file}`]))).toEqual(["Tick", "Not committed", "Untracked"]);
  expect(run(["branch", "--show-current"])).toBe("main");
  expect(run(["status", "--porcelain"])).toBe("");
  expect((await kept()).kept[0]?.branch).toBe("crew-kept/QUIZ-3");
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
});
