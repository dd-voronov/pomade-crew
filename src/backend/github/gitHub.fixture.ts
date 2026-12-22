// A project whose origin is a repository of the stand-in GitHub's, with a crewmate's branch in a worktree.

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { createStandInGitHub, gitHubAddress, type StandInGitHub } from "../../../e2e/support/github.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { type GitHubOptions, type GitHubProject, gitHubOf } from "./gitHub.ts";
import type { Answer, Refusal } from "./refusals.ts";

export const PROJECT = "nora/quizlab";
export const BRANCH = "crew/add-a-timer-1a2b";
export const TEXT = { title: "Add a timer", body: "## Intent\n\nA question closes after 30 seconds.\n" };
/** The messages of the commits pushed. */
export const SAID = () => Promise.resolve({ subject: TEXT.title, body: TEXT.body });
export const SHORT = () => Promise.resolve({ subject: "x", body: "" });
/** An hour after the stand-in's pull requests last changed: a check that has not reported by now never will. */
export const NOW = Date.parse("2026-01-05T11:00:00Z");

export type World = {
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

export function value<T>(answer: Answer<T>): T {
  if (!("text" in answer)) return answer;
  throw new Error(`${answer.reason}: ${answer.text}`);
}

export function refusal(answer: Answer<object>): Refusal {
  if ("text" in answer) return answer;
  throw new Error(`not refused: ${JSON.stringify(answer)}`);
}

export function createWorld(): World {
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
      const { version } = value(await branch.version({ branch: BRANCH, source: BRANCH, main: "main", text: SAID }));
      value(await branch.push(BRANCH, version));
      return version.commit;
    },
    slept,
  };
}

/** A world with a pull request open at one version of some work. */
export async function opened(): Promise<{ world: World; project: GitHubProject; number: number; head: string }> {
  const world = createWorld();
  world.work({ "timer.txt": "30\n" });
  const project = await world.project();
  const head = await world.send(project);
  const { number } = value(await project.pullRequests.open(BRANCH, head, TEXT));
  return { world, project, number, head };
}
