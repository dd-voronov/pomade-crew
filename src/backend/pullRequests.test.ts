import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { taskRecord } from "../tasks/record.fixture.ts";
import type { MergeOffer, TaskRecord } from "../tasks/record.ts";
import { BRANCH, createWorld, NOW, PROJECT, type World } from "./github/gitHub.fixture.ts";
import { gitHubOf } from "./github/gitHub.ts";
import type { FileVersion } from "./privateCopies/privateCopies.ts";
import { type PullRequests, pullRequests, type Published } from "./pullRequests.ts";

const WORDS = { subject: "Add a timer", body: "A question closes after 30 seconds." };
const SECRET = Array.from({ length: 30 }, (_, line) => `Round ${line}: what Nora plans next\n`).join("");
const RUNNING = { __typename: "CheckRun", name: "unit", workflowName: "CI", status: "IN_PROGRESS", conclusion: "", startedAt: "2026-01-05T10:01:15Z", detailsUrl: "" };
const FAILED = { ...RUNNING, status: "COMPLETED", conclusion: "FAILURE" };

type Project = World & {
  pulls: PullRequests;
  clock: { now: number };
  putBack: FileVersion[];
  tip(): string;
  publish(): ReturnType<PullRequests["publish"]>;
  /** The work up on a pull request, and the task whose card shows it. */
  shown(): Promise<{ task: TaskRecord; published: Published }>;
  press(task: TaskRecord, version?: string): ReturnType<PullRequests["merge"]>;
  place: { repo: string; worktree: string; branch: string };
};

function projectWith(files: Record<string, string> = { "timer.txt": "30\n" }): Project {
  const world = createWorld();
  world.work(files);
  const workspace = dirname(world.repo);
  mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
  const clock = { now: NOW };
  const putBack: FileVersion[] = [];
  const pulls = pullRequests({
    gitHub: gitHubOf({ ...world.options, now: () => clock.now }),
    git: { main: () => Promise.resolve("refs/heads/main") },
    workspace,
    say: () => {},
    now: () => clock.now,
  });
  const place = { repo: world.repo, worktree: world.worktree, branch: BRANCH };
  const tip = (): string => world.git("rev-parse", BRANCH);
  const publish: Project["publish"] = () => pulls.publish({ ...place, task: taskRecord({ repoDir: "quizlab", putBack }), head: tip(), message: () => Promise.resolve(WORDS) });
  return {
    ...world,
    pulls,
    clock,
    putBack,
    tip,
    publish,
    place,
    async shown() {
      const published = await publish();
      if (!published.ok) throw new Error(published.reason);
      const offer: MergeOffer = { cardId: "c", head: tip(), after: "close", ...WORDS, pushed: published.pushed };
      return { published, task: taskRecord({ repoDir: "quizlab", delivery: "direct-pr", branch: BRANCH, pullRequest: published.pullRequest, offers: [offer] }) };
    },
    press: (task, version = tip()) => pulls.merge({ ...place, task, cardId: "c", version, message: `${WORDS.subject}\n\n${WORDS.body}` }),
  };
}

describe("a card that goes up", () => {
  it("has its version on a pull request with the crewmate's words, as one commit", async () => {
    const made = projectWith();
    made.work({ "timer.txt": "20\n" });
    const { published } = await made.shown();
    expect(published).toEqual({ ok: true, pullRequest: { number: 1, url: `https://github.com/${PROJECT}/pull/1` }, pushed: made.remote("rev-parse", BRANCH), message: WORDS });
    expect(made.hub.read().pulls[PROJECT]).toMatchObject([{ title: WORDS.subject, body: WORDS.body, state: "OPEN" }]);
    expect(made.remote("rev-list", "--count", `main..${BRANCH}`)).toBe("1");
  });

  it("pushes nothing that holds a copy of a private file, unless the Owner put it back", async () => {
    const made = projectWith({ "plan.txt": SECRET, "timer.txt": "30\n" });
    mkdirSync(join(made.repo, "private"));
    writeFileSync(join(made.repo, "private/plan.txt"), SECRET);
    expect(await made.publish()).toEqual({ ok: false, reason: expect.stringContaining("plan.txt (a copy of ") });
    expect(made.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
    expect(made.hub.read().pulls).toEqual({});
    made.putBack.push({ path: "plan.txt", hash: made.git("rev-parse", `${BRANCH}:plan.txt`) });
    expect(await made.publish()).toMatchObject({ ok: true });
  });

  it.each([
    ["Add docs/plan.md", "docs/plan.md"],
    ["Add a timer, and the plan (`plan.md`).", "plan.md"],
    ["Copied from quizlab/private/rounds.md.", "quizlab/private/rounds.md"],
  ])("pushes no words that name a file left out: %s", async (body, name) => {
    const made = projectWith();
    const file = { path: "docs/plan.md", hash: "a".repeat(40), original: "quizlab/private/rounds.md", same: true, mode: "100644" };
    const at = { ...made.place, head: made.tip(), message: () => Promise.resolve({ ...WORDS, body }) };
    expect(await made.pulls.publish({ ...at, task: taskRecord({ repoDir: "quizlab", leftOut: [file] }) })).toEqual({ ok: false, reason: expect.stringContaining(`names ${name},`) });
    expect(made.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
    expect(await made.pulls.publish({ ...at, task: taskRecord({ repoDir: "quizlab", leftOut: [{ ...file, path: "docs/a-plan.md", original: "notes/other.md" }] }) })).toMatchObject({ ok: true });
  });

  it("is refused, saying whose move it is, before anything is pushed", async () => {
    const made = projectWith();
    made.hub.set({ outage: "signed-out" });
    expect(await made.publish()).toEqual({ ok: false, reason: expect.stringMatching(/gh auth login.*This is the captain's to do/) });
    expect(await made.pulls.problem(made.repo)).toContain("gh auth login");
    made.hub.set({ outage: "offline" });
    expect(await made.publish()).toEqual({ ok: false, reason: expect.stringContaining("Show the card again later") });
    expect(made.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
    made.hub.set({ outage: undefined });
    expect(await made.pulls.problem(made.repo)).toBeUndefined();
  });

  it("names the repository whose maintainer decides when the account may not merge there", async () => {
    const made = projectWith();
    made.hub.addRepository("liam/quizlab", { copyOf: PROJECT, viewerPermission: "READ" });
    made.hub.addRepository(PROJECT, { isFork: true, parent: { id: "R_1", name: "quizlab", owner: { id: "U_1", login: "liam" } } });
    expect(await made.publish()).toMatchObject({ ok: true, maintainer: "liam/quizlab" });
  });
});

describe("the press", () => {
  it("merges on GitHub, and says the same when it is asked again after a stop", async () => {
    const made = projectWith();
    const { task } = await made.shown();
    const merged = await made.press(task);
    expect(merged).toEqual({ ok: true, commit: made.remote("rev-parse", "main") });
    expect(await made.press(task)).toEqual(merged);
    expect(made.remote("log", "-1", "--format=%B", "main")).toBe(`${WORDS.subject}\n\n${WORDS.body}`);
    expect(made.git("rev-list", "--count", "main")).toBe("1");
  });

  it("waits for what passes by itself or in a terminal, and is refused what the crewmate has to put right", async () => {
    const made = projectWith();
    const { task } = await made.shown();
    const cases: [change: Parameters<World["hub"]["set"]>[0], waits: boolean, words: string, isNew?: true][] = [
      [{ checks: [RUNNING] }, true, "still running: CI / unit"],
      [{}, true, "No check has reported", true],
      [{ undecidedReads: 99 }, true, "still working out"],
      [{ outage: "offline" }, true, "GitHub could not be reached. Crew tries again."],
      [{ outage: "signed-out" }, true, "It goes on by itself then."],
      [{ outage: "rate-limit" }, true, "no more requests"],
      [{ checks: [FAILED] }, false, "did not pass: CI / unit"],
      [{ review: "REVIEW_REQUIRED" }, false, "approving review"],
      [{ mergeState: "BEHIND" }, false, "up to date with main"],
    ];
    const usual = { checks: [], updatedAt: "2026-01-05T10:00:00Z", undecidedReads: 0, outage: undefined, review: undefined, mergeState: undefined };
    for (const [change, waits, words, isNew = false] of cases) {
      made.hub.set({ ...usual, ...change });
      made.clock.now += 600_000;
      const [pull] = made.hub.read().pulls[PROJECT] ?? [];
      if (pull) made.hub.set({ pulls: { [PROJECT]: [{ ...pull, updatedAt: isNew ? new Date(made.clock.now).toISOString() : usual.updatedAt }] } });
      expect(await made.press(task), words).toEqual({ ok: false, waits, reason: expect.stringContaining(words) });
    }
    expect(made.remote("rev-list", "--count", "main")).toBe("1");
  });

  it("asks GitHub again only after some seconds, however often it is tried", async () => {
    const made = projectWith();
    const { task } = await made.shown();
    made.hub.set({ checks: [RUNNING] });
    await made.press(task);
    const calls = made.hub.calls().length;
    expect(await made.press(task)).toMatchObject({ waits: true });
    expect(made.hub.calls()).toHaveLength(calls);
    made.hub.set({ checks: [] });
    made.clock.now += 5_000;
    expect(await made.press(task)).toMatchObject({ ok: true });
  });

  it("sends the commit Crew added after it as a version of its own, waits for that one's checks, and merges it alone", async () => {
    const made = projectWith();
    const { task, published } = await made.shown();
    made.work({ "back.txt": "put back\n" });
    made.hub.set({ checks: [RUNNING] });
    expect(await made.press(task)).toMatchObject({ waits: true, reason: expect.stringContaining("still running") });
    const added = made.remote("rev-parse", BRANCH);
    expect(made.remote("rev-parse", `${added}^`)).toBe(published.pushed);
    made.hub.set({ checks: [] });
    made.clock.now += 5_000;
    const merged = await made.press(task);
    expect(merged).toMatchObject({ ok: true });
    expect(made.remote("rev-list", "--count", `main..${BRANCH}`)).toBe("2");
    expect(made.remote("show", "main:back.txt")).toBe("put back");
    // GitHub may take a merged branch away by itself: it is not pushed again.
    made.remote("update-ref", "-d", `refs/heads/${BRANCH}`);
    expect(await made.press(task)).toEqual(merged);
    expect(made.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
  });

  it("does not merge what somebody else pushed onto the pull request", async () => {
    const made = projectWith();
    const { task, published } = await made.shown();
    const theirs = made.remote("-c", "user.name=Liam", "-c", "user.email=liam@example.com", "commit-tree", `${published.pushed}^{tree}`, "-p", published.pushed, "-m", "a fix");
    made.remote("update-ref", `refs/heads/${BRANCH}`, theirs);
    expect(await made.press(task)).toMatchObject({ ok: false, waits: false, reason: expect.stringContaining("another version") });
    expect(made.remote("rev-list", "--count", "main")).toBe("1");
  });
});

describe("what is left of a branch", () => {
  const refs = (made: Project): string => made.git("for-each-ref", "refs/pomade-crew");

  it("goes from GitHub after the merge, also when GitHub was away first", async () => {
    const made = projectWith();
    const { task } = await made.shown();
    await made.press(task);
    made.hub.set({ outage: "offline" });
    expect(await made.pulls.leave(made.place)).toMatchObject({ ok: false, waits: true });
    made.hub.set({ outage: undefined });
    expect(await made.pulls.leave(made.place)).toEqual({ ok: true });
    expect(await made.pulls.leave(made.place)).toEqual({ ok: true });
    expect(made.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
    expect(refs(made)).toBe("");
  });

  it("goes also when GitHub's main was fetched and nothing was sent", async () => {
    const made = projectWith();
    for (const clear of [made.pulls.leave, made.pulls.drop]) {
      made.git("update-ref", `refs/pomade-crew/base/${BRANCH}`, "main");
      expect(await clear(made.place)).toEqual({ ok: true });
      expect(refs(made)).toBe("");
    }
    expect(made.hub.calls()).toEqual([]);
  });

  it("goes with its pull request on a drop, and nothing is asked of GitHub when nothing was sent", async () => {
    const made = projectWith();
    expect(await made.pulls.drop(made.place)).toEqual({ ok: true });
    expect(made.hub.calls()).toEqual([]);
    const { task } = await made.shown();
    expect(await made.pulls.mayDrop({ ...made.place, task })).toEqual({ ok: true });
    expect(await made.pulls.drop(made.place)).toEqual({ ok: true });
    expect(made.hub.read().pulls[PROJECT]).toMatchObject([{ state: "CLOSED" }]);
    expect(made.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
    expect(refs(made)).toBe("");
  });

  it("is not dropped when GitHub has merged what the card shows", async () => {
    const made = projectWith();
    const { task } = await made.shown();
    await made.press(task);
    expect(await made.pulls.mayDrop({ ...made.place, task })).toMatchObject({ ok: false, waits: false, reason: expect.stringContaining("Press Merge") });
  });

  it("is known to be on GitHub whole, or not", async () => {
    const made = projectWith();
    expect(await made.pulls.isSent(made.place)).toBe(false);
    await made.shown();
    expect(await made.pulls.isSent(made.place)).toBe(true);
    execFileSync("git", ["-C", made.worktree, "-c", "user.name=Nora", "-c", "user.email=nora@example.com", "commit", "-q", "--allow-empty", "-m", "nothing new"]);
    expect(await made.pulls.isSent(made.place)).toBe(true);
    made.work({ "timer.txt": "10\n" });
    expect(await made.pulls.isSent(made.place)).toBe(false);
    await made.pulls.forget(made.place);
    expect(refs(made)).toBe("");
  });
});
