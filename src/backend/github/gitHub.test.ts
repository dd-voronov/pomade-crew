import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createStandInGitHub, gitHubAddress, type StandInGitHub, type StandInRepository } from "../../../e2e/support/github.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { type GitHubOptions, type GitHubProject, gitHubOf } from "./gitHub.ts";
import type { Answer, Refusal } from "./refusals.ts";

const PROJECT = "nora/quizlab";
const BRANCH = "crew/add-a-timer-1a2b";
const TEXT = { title: "Add a timer", body: "## Intent\n\nA question closes after 30 seconds.\n" };
/** An hour after the stand-in's pull requests last changed: a check that has not reported by now never will. */
const NOW = Date.parse("2026-01-05T11:00:00Z");

type World = {
  repo: string;
  worktree: string;
  hub: StandInGitHub;
  git(...args: string[]): string;
  /** Git in a repository of the stand-in's. */
  remote(...args: string[]): string;
  /** Writes files in the crewmate's worktree and commits them; `null` takes one away. */
  work(files: Record<string, string | null>, message?: string): void;
  options: GitHubOptions;
  project(options?: GitHubOptions): Promise<GitHubProject>;
  /** The version of the branch as it is now, pushed. */
  send(project: GitHubProject): Promise<string>;
  slept: number[];
};

function value<T>(answer: Answer<T>): T {
  if (!("text" in answer)) return answer;
  throw new Error(`${answer.reason}: ${answer.text}`);
}

function refusal(answer: Answer<object>): Refusal {
  if ("text" in answer) return answer;
  throw new Error(`not refused: ${JSON.stringify(answer)}`);
}

function createWorld(): World {
  const folder = tempFolder();
  const repo = join(folder, "quizlab");
  const env = {
    PATH: "/usr/bin:/bin",
    HOME: folder,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: "Nora",
    GIT_AUTHOR_EMAIL: "nora@example.com",
    GIT_COMMITTER_NAME: "Nora",
    GIT_COMMITTER_EMAIL: "nora@example.com",
  };
  const run = (at: string, args: string[]): string => execFileSync("git", ["-C", at, ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] }).trim();
  mkdirSync(repo);
  run(repo, ["init", "-q", "-b", "main"]);
  writeFileSync(join(repo, "quiz.txt"), "one\ntwo\nthree\n");
  run(repo, ["add", "."]);
  run(repo, ["commit", "-qm", "chore: start the quiz"]);
  const hub = createStandInGitHub(join(folder, "github"), repo);
  const bare = hub.addRepository(PROJECT);
  run(repo, ["remote", "add", "origin", gitHubAddress(PROJECT)]);
  run(repo, ["push", "-q", "origin", "main"]);
  const worktree = join(folder, "worktree");
  run(repo, ["worktree", "add", "-q", "-b", BRANCH, worktree]);
  const slept: number[] = [];
  const options: GitHubOptions = {
    env: { ...env, PATH: `${hub.bin}:${env.PATH}` },
    programFolders: [],
    now: () => NOW,
    sleep: (ms) => {
      slept.push(ms);
      return Promise.resolve();
    },
  };
  const project = async (more: GitHubOptions = {}): Promise<GitHubProject> => value(await gitHubOf({ ...options, ...more }).project(repo)).project;
  return {
    repo,
    worktree,
    hub,
    git: (...args) => run(repo, args),
    remote: (...args) => run(bare, args),
    work(files, message = "wip") {
      for (const [name, text] of Object.entries(files)) {
        if (text === null) rmSync(join(worktree, name));
        else writeFileSync(join(worktree, name), text);
      }
      run(worktree, ["add", "-A"]);
      run(worktree, ["commit", "-qm", message]);
    },
    options,
    project,
    async send({ branch }) {
      const { version } = value(await branch.version({ branch: BRANCH, source: BRANCH, main: "main", subject: TEXT.title, body: TEXT.body }));
      value(await branch.push(BRANCH, version));
      return version.commit;
    },
    slept,
  };
}

/** A world with a pull request open at one version of some work. */
async function opened(): Promise<{ world: World; project: GitHubProject; number: number; head: string }> {
  const world = createWorld();
  world.work({ "timer.txt": "30\n" });
  const project = await world.project();
  const head = await world.send(project);
  const { number } = value(await project.pullRequests.open(BRANCH, head, TEXT));
  return { world, project, number, head };
}

const run = (name: string, status: string, conclusion = "", more = {}) => ({
  __typename: "CheckRun",
  completedAt: "2026-01-05T10:03:21Z",
  conclusion,
  detailsUrl: `https://github.com/nora/quizlab/actions/runs/1/job/${name.length}`,
  name,
  startedAt: "2026-01-05T10:01:15Z",
  status,
  workflowName: "CI",
  ...more,
});
const status = (context: string, state: string) => ({ __typename: "StatusContext", context, startedAt: "2026-01-05T10:01:55Z", state, targetUrl: "https://ci.example.com/1" });

describe("the project", () => {
  it("is the origin's repository, its default branch, and what the account may do there", async () => {
    const world = createWorld();
    const repository = { host: "github.com", owner: "nora", name: "quizlab", address: gitHubAddress(PROJECT) };
    expect((await world.project()).place).toEqual({ from: repository, into: repository, base: "main", mayMerge: true });
  });

  // Each case changes the one world and puts it back: making a world takes seconds on a busy Mac.
  it("is refused with what to do before anything is pushed", async () => {
    const world = createWorld();
    const usual = world.hub.read();
    const config = readFileSync(join(world.repo, ".git/config"), "utf8");
    const only = (change: Partial<StandInRepository>) => ({ hub }: World) => hub.set({ repositories: { [PROJECT]: { ...(usual.repositories[PROJECT] as StandInRepository), ...change } } });
    const cases: [string, (world: World) => void, Refusal["reason"], string][] = [
      ["signed out", ({ hub }) => hub.set({ outage: "signed-out" }), "signed-out", "Run `gh auth login --hostname github.com`"],
      ["signed in with an ended token", ({ hub }) => hub.set({ outage: "bad-token" }), "signed-out", "its sign-in has ended"],
      ["offline", ({ hub }) => hub.set({ outage: "offline" }), "network", "github.com could not be reached"],
      ["behind a proxy that is down", ({ hub }) => hub.set({ outage: "refused" }), "network", "Check the internet connection"],
      ["over its limit", ({ hub }) => hub.set({ outage: "rate-limit" }), "rate-limit", "within the hour"],
      ["no remote", ({ git }) => git("remote", "remove", "origin"), "no-remote", "git remote add origin"],
      [
        "two remotes, none of them origin",
        ({ git }) => {
          git("remote", "rename", "origin", "work");
          git("remote", "add", "home", gitHubAddress("nora/other"));
        },
        "no-remote",
        "home, work and none is called origin",
      ],
      ["a remote on the disk", ({ git }) => git("remote", "set-url", "origin", "/srv/quizlab.git"), "not-github", "local-only"],
      ["another host nobody signed in to", ({ git }) => git("remote", "set-url", "origin", "https://git.example.com/nora/quizlab.git"), "signed-out", "gh auth login --hostname git.example.com"],
      ["a repository the account cannot see", ({ git }) => git("remote", "set-url", "origin", gitHubAddress("nora/gone")), "no-repository", "no repository nora/gone"],
      ["an account that may only read", only({ viewerPermission: "READ" }), "no-push", "gh repo fork --remote"],
      ["an account that may only triage", only({ viewerPermission: "TRIAGE" }), "no-push", "may not push to nora/quizlab"],
      ["a repository nothing was pushed to", only({ defaultBranchRef: { name: "" } }), "empty-repository", "Push the project's main there first"],
      ["an archived repository", only({ isArchived: true }), "archived", "unarchive"],
      ["a repository without squash merging", only({ squashMergeAllowed: false }), "no-squash", "under Pull Requests"],
    ];
    for (const [name, change, reason, text] of cases) {
      change(world);
      expect(refusal(await gitHubOf(world.options).project(world.repo)), name).toMatchObject({ reason, text: expect.stringContaining(text) });
      writeFileSync(join(world.repo, ".git/config"), config);
      world.hub.set({ outage: undefined, ...usual });
    }
    expect(world.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
  });

  it("is refused when gh is not there, and when it does not answer in time", async () => {
    const world = createWorld();
    const missing = await gitHubOf({ ...world.options, env: { ...world.options.env, PATH: "/usr/bin:/bin" } }).project(world.repo);
    expect(refusal(missing)).toMatchObject({ reason: "gh-missing", text: expect.stringContaining("brew install gh") });
    world.hub.set({ hang: "repo view" });
    expect(refusal(await gitHubOf({ ...world.options, ghMs: 300 }).project(world.repo)).reason).toBe("network");
  });

  const fork = { isFork: true, parent: { id: "R_1", name: "quizlab", owner: { id: "O_1", login: "liam" } } };

  it("of a fork goes into the repository it came from, where the maintainer merges", async () => {
    const world = createWorld();
    world.hub.addRepository("liam/quizlab", { copyOf: PROJECT, viewerPermission: "READ", squashMergeAllowed: false });
    world.hub.addRepository(PROJECT, fork);
    world.work({ "timer.txt": "30\n" });
    const project = await world.project();
    expect(project.place).toMatchObject({ from: { owner: "nora" }, into: { owner: "liam", address: gitHubAddress("liam/quizlab") }, mayMerge: false });
    const head = await world.send(project);
    const { number } = value(await project.pullRequests.open(BRANCH, head, TEXT));
    expect(world.hub.read().pulls["liam/quizlab"]).toMatchObject([{ from: PROJECT, title: TEXT.title }]);
    // The same branch again finds it by the fork's owner.
    expect(value(await project.pullRequests.open(BRANCH, head, TEXT))).toMatchObject({ number, created: false });
    expect(refusal(await project.pullRequests.merge(number, head, TEXT))).toMatchObject({ reason: "no-merge", text: expect.stringContaining("liam/quizlab") });
  });

  it("of a fork the person chose as their own with gh stays in it", async () => {
    const world = createWorld();
    world.hub.addRepository(PROJECT, fork);
    world.git("config", "remote.origin.gh-resolved", "base");
    expect((await world.project()).place).toMatchObject({ into: { owner: "nora" }, mayMerge: true });
  });
});

describe("a version", () => {
  it("is one commit with the branch's tree: a file taken out again is in nothing that is pushed", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n", "plan.txt": "the private plan\n" });
    world.work({ "plan.txt": null });
    const commit = await world.send(await world.project());
    expect(world.remote("rev-parse", `${BRANCH}^{tree}`)).toBe(world.git("rev-parse", `${BRANCH}^{tree}`));
    expect(world.remote("rev-list", "--parents", BRANCH, "^main")).toBe(`${commit} ${world.remote("rev-parse", "main")}`);
    expect(world.remote("rev-list", "--objects", "--all")).not.toContain("plan.txt");
    expect(world.git("log", "--format=%s", `main..${BRANCH}`).split("\n")).toHaveLength(2);
    expect(world.remote("log", "-1", "--format=%an|%B", BRANCH)).toBe(`Nora|${TEXT.title}\n\n${TEXT.body.trimEnd()}`);
  });

  it("stands on the one before it, so the pull request goes on and nothing is forced", async () => {
    const { world, project, number, head } = await opened();
    world.work({ "timer.txt": "20\n" });
    const second = await world.send(project);
    expect(world.remote("rev-list", BRANCH, "^main").split("\n")).toEqual([second, head]);
    expect(value(await project.pullRequests.open(BRANCH, second, { ...TEXT, title: "Add a 20 second timer" }))).toEqual({ ok: true, number, url: `https://github.com/nora/quizlab/pull/${number}`, created: false });
    expect(value(await project.pullRequests.read(number)).pullRequest).toMatchObject({ head: second, title: "Add a 20 second timer" });
  });

  it("is the same one for the same work, pushed or not", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n" });
    const { branch } = await world.project();
    const input = { branch: BRANCH, source: BRANCH, main: "main", subject: TEXT.title, body: TEXT.body };
    const first = value(await branch.version(input));
    expect(value(await branch.version({ ...input, body: "Other words." }))).toEqual(first);
    value(await branch.push(BRANCH, first.version));
    value(await branch.push(BRANCH, first.version));
    expect(value(await branch.version(input))).toEqual(first);
    // One that was made and never pushed is not under the next one.
    world.work({ "timer.txt": "20\n" });
    value(await branch.version(input));
    world.work({ "timer.txt": "10\n" });
    const last = await world.send(await world.project());
    expect(world.remote("rev-list", BRANCH, "^main").split("\n")).toEqual([last, first.version.commit]);
  });

  it("takes in the base branch when the crewmate merged it", async () => {
    const { world, project } = await opened();
    world.git("commit", "-q", "--allow-empty", "-m", "chore: go on");
    world.git("push", "-q", "origin", "main");
    execFileSync("git", ["-C", world.worktree, "-c", "user.name=Nora", "-c", "user.email=nora@example.com", "merge", "-q", "--no-edit", "main"]);
    const second = await world.send(project);
    expect(world.remote("merge-base", "main", second)).toBe(world.remote("rev-parse", "main"));
    expect(world.remote("diff", "--name-only", "main", second)).toBe("timer.txt");
  });

  it("shows the crewmate's changes alone when main on GitHub has moved on, and merges over it", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n" });
    world.git("commit", "-q", "--allow-empty", "-m", "chore: go on");
    world.git("push", "-q", "origin", "main");
    const moved = world.git("rev-parse", "main");
    // The person's own main has not heard of it.
    world.git("reset", "-q", "--hard", "main~1");
    const project = await world.project();
    const { version } = value(await project.branch.version({ branch: BRANCH, source: BRANCH, main: "main", subject: "x", body: "" }));
    expect(version.base).toBe(moved);
    value(await project.branch.push(BRANCH, version));
    expect(world.remote("diff", "--name-only", `main...${BRANCH}`)).toBe("timer.txt");
    const { number } = value(await project.pullRequests.open(BRANCH, version.commit, TEXT));
    const { mergeCommit } = value(await project.pullRequests.merge(number, version.commit, TEXT));
    expect(world.remote("rev-parse", `${mergeCommit}^`)).toBe(moved);
  });

  it("is all a push takes, never the crewmate's own commit", async () => {
    const { world, project } = await opened();
    await expect(project.branch.push(BRANCH, { commit: world.git("rev-parse", BRANCH) })).rejects.toThrow("is not the last version made");
  });

  it("is refused where a pull request would show the person's own unpushed commits", async () => {
    const world = createWorld();
    writeFileSync(join(world.repo, "draft.txt"), "mine\n");
    world.git("add", ".");
    world.git("commit", "-qm", "wip: mine");
    execFileSync("git", ["-C", world.worktree, "reset", "-q", "--hard", "main"]);
    world.work({ "timer.txt": "30\n" });
    const { branch } = await world.project();
    const answer = refusal(await branch.version({ branch: BRANCH, source: BRANCH, main: "main", subject: "x", body: "" }));
    expect(answer).toMatchObject({ reason: "base-not-pushed", text: expect.stringContaining("1 commit of the local main") });
  });

  it("is refused with nothing in it", async () => {
    const world = createWorld();
    const { branch } = await world.project();
    expect(refusal(await branch.version({ branch: BRANCH, source: BRANCH, main: "main", subject: "x", body: "" })).reason).toBe("no-changes");
  });

  it("is never pushed over a commit somebody else pushed", async () => {
    const { world, project, head } = await opened();
    const theirs = world.remote("-c", "user.name=Liam", "-c", "user.email=liam@example.com", "commit-tree", `${head}^{tree}`, "-p", head, "-m", "a fix");
    world.remote("update-ref", `refs/heads/${BRANCH}`, theirs);
    world.work({ "timer.txt": "20\n" });
    const input = { branch: BRANCH, source: BRANCH, main: "main", subject: "x", body: "" };
    expect(refusal(await project.branch.version(input))).toMatchObject({ reason: "branch-moved", text: expect.stringContaining(BRANCH) });
    expect(refusal(await project.branch.remove(BRANCH)).reason).toBe("branch-moved");
    // The same when it comes between making the version and pushing it.
    world.remote("update-ref", `refs/heads/${BRANCH}`, head);
    const { version } = value(await project.branch.version(input));
    world.remote("update-ref", `refs/heads/${BRANCH}`, theirs);
    expect(refusal(await project.branch.push(BRANCH, version)).reason).toBe("branch-moved");
    expect(world.remote("rev-parse", BRANCH)).toBe(theirs);
  });

  it("gives the host's words when it takes no push", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n" });
    const project = await world.project();
    const { version } = value(await project.branch.version({ branch: BRANCH, source: BRANCH, main: "main", subject: "x", body: "" }));
    writeFileSync(join(world.hub.read().repositories[PROJECT]?.bare ?? "", "hooks/pre-receive"), "#!/bin/sh\necho 'Push cannot contain secrets' >&2\nexit 1\n", { mode: 0o755 });
    expect(refusal(await project.branch.push(BRANCH, version))).toMatchObject({ reason: "host-refused", text: expect.stringContaining("Push cannot contain secrets") });
  });

  it("goes from GitHub with its branch, once or twice", async () => {
    const { world, project } = await opened();
    value(await project.branch.remove(BRANCH));
    expect(world.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
    expect(world.git("for-each-ref", "refs/pomade-crew")).toBe("");
    value(await project.branch.remove(BRANCH));
  });
});

describe("opening", () => {
  it("gives the title and body as they are", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n" });
    const project = await world.project();
    const head = await world.send(project);
    const text = { title: '--web $(touch owned) "`x`"; true', body: "-\n$HOME `x` \"y\"\n" };
    value(await project.pullRequests.open(BRANCH, head, text));
    expect(world.hub.read().pulls[PROJECT]).toMatchObject([text]);
    expect(world.hub.calls().flat()).not.toContain("--web");
  });

  it("is done when the pull request shows the version just pushed", async () => {
    const { world, project, number, head } = await opened();
    world.work({ "timer.txt": "20\n" });
    const second = await world.send(project);
    world.hub.set({ lateReads: 2 });
    expect(value(await project.pullRequests.open(BRANCH, second, TEXT))).toMatchObject({ number });
    expect(world.slept).toEqual([1_000, 2_000]);
    expect(value(await project.pullRequests.read(number)).pullRequest.head).toBe(second);
    world.work({ "timer.txt": "10\n" });
    const third = await world.send(project);
    world.hub.set({ lateReads: 99 });
    expect(refusal(await project.pullRequests.open(BRANCH, third, TEXT)).reason).toBe("not-shown");
    expect(second).not.toBe(head);
  });

  it("finds the pull request when GitHub's answer was lost", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n" });
    const project = await world.project();
    const head = await world.send(project);
    world.hub.set({ loseCreate: true });
    expect(value(await project.pullRequests.open(BRANCH, head, TEXT))).toMatchObject({ number: 1, created: true });
    expect(value(await project.pullRequests.open(BRANCH, head, TEXT))).toMatchObject({ number: 1, created: false });
    expect(world.hub.read().pulls[PROJECT]).toHaveLength(1);
  });

  it("is refused with GitHub's words, and for one that was closed or merged", async () => {
    const world = createWorld();
    world.work({ "timer.txt": "30\n" });
    const project = await world.project();
    const head = await world.send(project);
    world.hub.set({ refuseCreate: "No commits between main and x" });
    expect(refusal(await project.pullRequests.open(BRANCH, head, TEXT)).text).toBe("GitHub refused to open the pull request: No commits between main and x.");
    world.hub.set({ refuseCreate: "" });
    const { number } = value(await project.pullRequests.open(BRANCH, head, TEXT));
    const { pulls } = world.hub.read();
    world.hub.set({ pulls: { [PROJECT]: (pulls[PROJECT] ?? []).map((pull) => ({ ...pull, state: "CLOSED" })) } });
    expect(refusal(await project.pullRequests.open(BRANCH, head, TEXT)).reason).toBe("closed");
    expect(refusal(await project.pullRequests.merge(number, head, TEXT)).reason).toBe("closed");
  });
});

describe("merging", () => {
  it("lands one commit with the words given, and says so when asked again", async () => {
    const { world, project, number } = await opened();
    world.work({ "timer.txt": "20\n" });
    const head = await world.send(project);
    world.hub.set({ checks: [run("test", "COMPLETED", "SUCCESS"), run("docs", "COMPLETED", "SKIPPED"), status("deploy", "SUCCESS")] });
    const before = world.remote("rev-parse", "main");
    const { mergeCommit } = value(await project.pullRequests.merge(number, head, TEXT));
    expect(world.remote("rev-list", "main", `^${before}`)).toBe(mergeCommit);
    expect(world.remote("log", "-1", "--format=%s", "main")).toBe(TEXT.title);
    expect(world.remote("show", "main:timer.txt")).toBe("20");
    expect(refusal(await project.pullRequests.merge(number, head, TEXT))).toMatchObject({ reason: "already-merged", mergeCommit, shown: true });
    expect(refusal(await project.pullRequests.merge(number, before, TEXT))).toMatchObject({ reason: "already-merged", shown: false });
    value(await project.branch.remove(BRANCH));
  });

  // Each case changes the one world and puts it back: making a world takes seconds on a busy Mac.
  it("waits or is refused with what to do, and main stays as it was", async () => {
    const { world, project, number, head } = await opened();
    const before = world.remote("rev-parse", "main");
    const usual = { checks: [], outage: undefined, review: undefined, mergeState: undefined, undecidedReads: 0, refuseMerge: undefined };
    const cases: [string, Parameters<StandInGitHub["set"]>[0], Refusal["reason"], string][] = [
      ["a check runs", { checks: [run("test", "IN_PROGRESS"), run("lint", "COMPLETED", "SUCCESS")] }, "checks-running", "A check on the pull request is still running: CI / test."],
      ["a check waits its turn", { checks: [run("test", "QUEUED"), status("deploy", "PENDING")] }, "checks-running", "2 checks on the pull request are still running: CI / test, deploy."],
      ["a check failed while another runs", { checks: [run("test", "COMPLETED", "FAILURE"), run("lint", "IN_PROGRESS")] }, "checks-failed", "A check on the pull request did not pass: CI / test."],
      ["a status failed", { checks: [status("deploy", "ERROR")] }, "checks-failed", "deploy"],
      ["a check was cancelled", { checks: [run("test", "COMPLETED", "CANCELLED")] }, "checks-failed", "CI / test"],
      ["a check ended in a way Crew does not know", { checks: [run("test", "COMPLETED", "PERHAPS")] }, "unreadable", "Nothing is taken as passed"],
      ["the checks are not in the answer", { checks: null }, "unreadable", "Nothing is taken as passed"],
      ["a review is wanted", { review: "REVIEW_REQUIRED" }, "review-required", "an approving review"],
      ["a reviewer asked for changes", { review: "CHANGES_REQUESTED" }, "review-required", "asked for changes"],
      ["the branch is behind", { mergeState: "BEHIND" }, "behind", "up to date with main"],
      ["a rule holds it back", { mergeState: "BLOCKED" }, "blocked", "by the merge button"],
      ["GitHub does not make up its mind", { undecidedReads: 99 }, "undecided", "in a minute"],
      ["GitHub refuses the merge itself", { refuseMerge: "Changes must be made through the merge queue" }, "host-refused", "GitHub refused to merge the pull request: Changes must be made through the merge queue."],
      ["the network is down", { outage: "offline" }, "network", "github.com"],
    ];
    for (const [name, state, reason, text] of cases) {
      world.hub.set({ ...usual, ...state });
      expect(refusal(await project.pullRequests.merge(number, head, TEXT)), name).toMatchObject({ reason, text: expect.stringContaining(text) });
    }
    expect(world.remote("rev-parse", "main")).toBe(before);
  });

  it("is refused for a conflict", async () => {
    const world = createWorld();
    world.work({ "quiz.txt": "one\n2\nthree\n" });
    const project = await world.project();
    const head = await world.send(project);
    const { number } = value(await project.pullRequests.open(BRANCH, head, TEXT));
    writeFileSync(join(world.repo, "quiz.txt"), "one\nII\nthree\n");
    world.git("commit", "-qam", "feat: count as Rome did");
    world.git("push", "-q", "origin", "main");
    expect(refusal(await project.pullRequests.merge(number, head, TEXT))).toMatchObject({ reason: "conflict", text: expect.stringContaining("conflicts with main") });
  });

  it("is refused at another version, also one that arrives with the merge", async () => {
    const { world, project, number, head } = await opened();
    world.work({ "timer.txt": "20\n" });
    const second = await world.send(project);
    expect(refusal(await project.pullRequests.merge(number, head, TEXT)).reason).toBe("head-moved");
    world.hub.set({ beforeMerge: head });
    expect(refusal(await project.pullRequests.merge(number, second, TEXT)).reason).toBe("head-moved");
    expect(world.remote("rev-list", "--count", "main")).toBe("1");
  });

  it("waits for the checks of a new version to start, then takes it that there are none", async () => {
    const { world, number, head } = await opened();
    const early = await world.project({ now: () => Date.parse("2026-01-05T10:01:59Z") });
    expect(refusal(await early.pullRequests.merge(number, head, TEXT)).reason).toBe("checks-not-started");
    // What GitHub has not worked out may be a conflict, which waiting for checks does not settle.
    world.hub.set({ undecidedReads: 99 });
    expect(refusal(await early.pullRequests.merge(number, head, TEXT)).reason).toBe("undecided");
    world.hub.set({ undecidedReads: 0 });
    const later = await world.project({ now: () => Date.parse("2026-01-05T10:02:00Z") });
    value(await later.pullRequests.merge(number, head, TEXT));
  });

  it("tries again while GitHub works it out, and when main moved under it", async () => {
    const { world, project, number, head } = await opened();
    world.hub.set({ undecidedReads: 2, baseMovedTimes: 1 });
    value(await project.pullRequests.merge(number, head, TEXT));
    expect(world.slept).toEqual([1_000, 2_000, 3_000]);
  });

  it("knows a merge whose answer was lost", async () => {
    const { world, project, number, head } = await opened();
    world.hub.set({ loseMerge: true });
    const { mergeCommit } = value(await project.pullRequests.merge(number, head, TEXT));
    expect(world.remote("rev-parse", "main")).toBe(mergeCommit);
  });
});

it("asks gh for nothing but what the module says it does", async () => {
  const { world, project, number, head } = await opened();
  value(await project.pullRequests.merge(number, head, TEXT));
  const verbs = new Set(world.hub.calls().map(([group, verb]) => (group === "api" ? "api" : `${group} ${verb}`)));
  expect([...verbs].sort()).toEqual(["api", "pr create", "pr list", "pr view", "repo view"]);
  expect(readFileSync(join(world.repo, "quiz.txt"), "utf8")).toBe("one\ntwo\nthree\n");
  expect(world.git("status", "--porcelain")).toBe("");
});
