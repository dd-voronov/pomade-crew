// The local main beside GitHub's before a crewmate starts: real repositories, and the stand-in for `gh`.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it } from "vitest";

import { createWorld, PROJECT, type World } from "./github/gitHub.fixture.ts";
import { gitHubOf } from "./github/gitHub.ts";
import { type PullRequests, pullRequests } from "./pullRequests.ts";

type Project = World & {
  ready: PullRequests["ready"];
  /** Somebody's commits on GitHub's main, each with these files. */
  theirs(...commits: Record<string, string>[]): string;
  /** A commit on the local main. */
  mine(file?: string): void;
  /** The refs, the index and the files of the project's folder. */
  all(): string;
};

function project(): Project {
  const world = createWorld();
  const { repo, git, remote } = world;
  const pulls = pullRequests({
    gitHub: gitHubOf(world.options),
    git: { main: () => Promise.resolve(`refs/heads/${git("for-each-ref", "refs/heads/main") === "" ? "master" : "main"}`) },
    workspace: dirname(repo),
    say: () => {},
  });
  return {
    ...world,
    ready: pulls.ready,
    theirs(...commits) {
      const clone = join(dirname(repo), "liam");
      if (!existsSync(clone)) execFileSync("git", ["clone", "-q", remote("rev-parse", "--absolute-git-dir"), clone]);
      const run = (...args: string[]) => execFileSync("git", ["-C", clone, "-c", "user.name=Liam", "-c", "user.email=liam@example.com", ...args]);
      for (const files of commits) {
        for (const [name, text] of Object.entries(files)) writeFileSync(join(clone, name), text);
        run("add", "-Af");
        run("commit", "-qm", `feat: ${Object.keys(files).join()}`);
      }
      run("push", "-q", "origin", "HEAD:main");
      return remote("rev-parse", "main");
    },
    mine(file = "mine.txt") {
      writeFileSync(join(repo, file), "mine\n");
      git("add", ".");
      git("commit", "-qm", `wip: ${file}`);
    },
    all: () => [git("for-each-ref"), git("symbolic-ref", "HEAD"), git("ls-files", "--stage"), git("status", "--porcelain", "--ignored"), git("diff"), git("stash", "list")].join("\n--\n"),
  };
}

const TWO = [{ "rounds.txt": "1\n" }, { "quiz.txt": "one\ntwo\nthree\nfour\n" }];

it("starts at once when main is GitHub's, whatever the answer", async () => {
  const at = project();
  const before = at.all();
  for (const choice of [undefined, "pull", "as-is"] as const) expect(await at.ready(at.repo, choice)).toEqual({ ok: true });
  expect(at.all()).toBe(before);
});

it("asks for the captain's answer when main is behind, and leaves nothing here", async () => {
  const at = project();
  const before = at.all();
  at.theirs(...TWO);
  expect(await at.ready(at.repo)).toEqual({
    ok: false,
    reason:
      "A crewmate starts from the local main, and it is 2 commits behind GitHub's main. Ask the captain whether to pull first; do not choose yourself. Then make the same call again with the answer: `--main pull` moves the local main forward and starts, `--main as-is` starts from the local main as it is.",
  });
  expect(at.all()).toBe(before);
  expect(await at.ready(at.repo, "as-is")).toEqual({ ok: true });
  expect(at.all()).toBe(before);
});

it("pulls main where it is checked out, beside work it does not touch", async () => {
  const at = project();
  // Settings of the person's own that would put changes aside, or make another commit.
  at.git("config", "merge.autoStash", "true");
  at.git("config", "branch.main.mergeOptions", "--no-ff");
  const tip = at.theirs(...TWO);
  writeFileSync(join(at.repo, "draft.txt"), "a draft\n");
  writeFileSync(join(at.repo, "staged.txt"), "staged\n");
  at.git("add", "staged.txt");
  expect(await at.ready(at.repo, "pull")).toEqual({ ok: true, pulled: 2 });
  expect(at.git("rev-parse", "HEAD")).toBe(tip);
  expect(at.git("symbolic-ref", "HEAD")).toBe("refs/heads/main");
  expect(readFileSync(join(at.repo, "rounds.txt"), "utf8")).toBe("1\n");
  expect(at.git("status", "--porcelain").split("\n")).toEqual(["A  staged.txt", "?? draft.txt"]);
  expect(at.git("for-each-ref", "refs/pomade-crew")).toBe("");
});

it("pulls main when another branch is checked out, and leaves that one's files alone", async () => {
  const at = project();
  at.git("switch", "-qc", "sketch");
  const tip = at.theirs(...TWO);
  writeFileSync(join(at.repo, "quiz.txt"), "changed\n");
  expect(await at.ready(at.repo, "pull")).toEqual({ ok: true, pulled: 2 });
  expect(at.git("rev-parse", "main")).toBe(tip);
  expect(at.git("status", "--porcelain")).toBe("M quiz.txt");
  expect(readFileSync(join(at.repo, "quiz.txt"), "utf8")).toBe("changed\n");
});

it.each<[string, (at: Project) => void, string]>([
  ["a changed file", ({ repo }) => writeFileSync(join(repo, "quiz.txt"), "changed\n"), "are in the way: quiz.txt."],
  [
    "a staged file",
    ({ repo, git }) => {
      writeFileSync(join(repo, "quiz.txt"), "changed\n");
      git("add", ".");
    },
    "are in the way: quiz.txt.",
  ],
  ["a new file", ({ repo }) => writeFileSync(join(repo, "rounds.txt"), "mine\n"), "are in the way: rounds.txt."],
  [
    "a file git ignores",
    ({ repo }) => {
      writeFileSync(join(repo, ".git/info/exclude"), "rounds.txt\n");
      writeFileSync(join(repo, "rounds.txt"), "mine\n");
    },
    "are in the way: rounds.txt.",
  ],
  ["another git at work", ({ repo }) => writeFileSync(join(repo, ".git/index.lock"), ""), "index.lock': File exists."],
])("does not pull over %s: everything is as it was", async (_what, set, words) => {
  const at = project();
  at.git("config", "merge.autoStash", "true");
  at.theirs(...TWO);
  set(at);
  const before = at.all();
  const files = ["quiz.txt", "rounds.txt"].map((name) => (existsSync(join(at.repo, name)) ? readFileSync(join(at.repo, name), "utf8") : null));
  const answer = await at.ready(at.repo, "pull");
  expect(answer).toEqual({ ok: false, reason: expect.stringMatching(/^The local main was not pulled, and it is as it was, with the files in its folder\. git could not move main forward: .* `--main as-is` starts from the local main as it is, if the captain says so\.$/s) });
  expect(answer).toEqual({ ok: false, reason: expect.stringContaining(words) });
  expect(at.all()).toBe(before);
  expect(["quiz.txt", "rounds.txt"].map((name) => (existsSync(join(at.repo, name)) ? readFileSync(join(at.repo, name), "utf8") : null))).toEqual(files);
});

it("does not pull a main that is being rebased", async () => {
  const at = project();
  at.theirs(...TWO);
  const tip = at.git("rev-parse", "main");
  at.git("switch", "-qc", "sketch");
  at.mine("quiz.txt");
  at.git("switch", "-q", "main");
  // A rebase that stops at once holds main without having it checked out.
  at.git("-c", "sequence.editor=echo break >", "rebase", "-qi", "sketch~1");
  expect(at.git("for-each-ref", "--format=%(worktreepath)", "refs/heads/main")).toBe("");
  expect(await at.ready(at.repo, "pull")).toEqual({ ok: false, reason: expect.stringContaining("checked out at") });
  expect(at.git("rev-parse", "main")).toBe(tip);
});

it.each([undefined, "pull", "as-is"] as const)("refuses a main with commits GitHub lacks, with the answer %s", async (choice) => {
  const at = project();
  at.mine();
  const before = at.all();
  expect(await at.ready(at.repo, choice)).toEqual({
    ok: false,
    reason: "The local main has 1 commit that GitHub's main does not have, and the pull request would show them too. Tell the captain to push main first, then make the call again. No value of `--main` goes past this.",
  });
  at.theirs(...TWO);
  expect(await at.ready(at.repo, choice)).toEqual({
    ok: false,
    reason: "The local main and GitHub's main have gone apart: 1 commit only here, 2 commits only there. Tell the captain to bring the two together first and push main, then make the call again. No value of `--main` goes past this.",
  });
  expect(at.all()).toBe(before);
});

it("is refused with GitHub away, for gh and for git", async () => {
  const at = project();
  const before = at.all();
  at.hub.set({ outage: "offline" });
  expect(await at.ready(at.repo, "as-is")).toEqual({ ok: false, reason: expect.stringMatching(/^This work is delivered as a pull request, and that cannot be done now\. github\.com could not be reached/) });
  at.hub.set({ outage: undefined });
  const { bare } = at.hub.read().repositories[PROJECT] ?? { bare: "" };
  at.git("config", `url.${bare}.insteadOf`, "nowhere");
  at.git("config", `url.${bare}-gone.insteadOf`, "https://github.com/");
  expect(await at.ready(at.repo, "as-is")).toEqual({ ok: false, reason: expect.stringMatching(/^This work is delivered as a pull request, and that cannot be done now\. git could not read the branches on GitHub/) });
  expect(at.all()).toBe(before);
});

it("compares a fork's main with the repository the pull request goes into", async () => {
  const at = project();
  const upstream = at.hub.addRepository("liam/quizlab", { copyOf: PROJECT, viewerPermission: "READ" });
  at.hub.addRepository(PROJECT, { isFork: true, parent: { id: "R_1", name: "quizlab", owner: { id: "U_1", login: "liam" } } });
  expect(await at.ready(at.repo)).toEqual({ ok: true });
  at.theirs(...TWO);
  expect(await at.ready(at.repo)).toEqual({ ok: true });
  execFileSync("git", ["-C", upstream, "fetch", "-q", at.remote("rev-parse", "--absolute-git-dir"), "main:main"]);
  expect(await at.ready(at.repo)).toEqual({ ok: false, reason: expect.stringContaining("2 commits behind main of liam/quizlab on GitHub.") });
  expect(await at.ready(at.repo, "pull")).toEqual({ ok: true, pulled: 2 });
  at.mine();
  expect(await at.ready(at.repo)).toEqual({ ok: false, reason: expect.stringContaining("This account may not push there, so tell the captain to take them off the local main first") });
});

it("pulls no branch of another name into main", async () => {
  const at = project();
  at.git("branch", "-m", "main", "master");
  at.theirs(...TWO);
  const before = at.all();
  for (const choice of [undefined, "pull"] as const) expect(await at.ready(at.repo, choice)).toEqual({ ok: false, reason: expect.stringContaining("Crew does not pull main into a branch of another name.") });
  expect(at.all()).toBe(before);
  expect(await at.ready(at.repo, "as-is")).toEqual({ ok: true });
});

it("pulls once for two starts at once, and both go on", async () => {
  const at = project();
  mkdirSync(join(at.repo, ".git/hooks"), { recursive: true });
  writeFileSync(join(at.repo, ".git/hooks/post-merge"), "#!/bin/sh\necho pulled >> .git/pulls\n", { mode: 0o755 });
  const tip = at.theirs(...TWO);
  const answers = await Promise.all([at.ready(at.repo, "pull"), at.ready(at.repo, "pull"), at.ready(at.repo)]);
  expect(answers).toEqual([{ ok: true, pulled: 2 }, { ok: true }, { ok: true }]);
  expect(at.git("rev-parse", "main")).toBe(tip);
  expect(at.git("status", "--porcelain")).toBe("");
  expect(readFileSync(join(at.repo, ".git/pulls"), "utf8")).toBe("pulled\n");
});
