// A real git repository with a crewmate's branch in its worktree, and `pomade-git` as the e2e specs have it: the
// stand-in, or a built one of Pomade's that `CREW_E2E_POMADE_GIT` names.

import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { type Git, gitOf } from "./git.ts";

export const BUILT_POMADE_GIT = process.env.CREW_E2E_POMADE_GIT;
const POMADE_GIT = BUILT_POMADE_GIT ?? fileURLToPath(new URL("../../e2e/support/pomade-git.mjs", import.meta.url));

export type GitWorld = {
  git: Git;
  repo: string;
  home: string;
  /** Runs git in the project's folder, or in another. */
  run(args: string[], folder?: string): string;
  /** Writes a file and commits it; the commit. */
  commit(folder: string, file: string, text: string, message?: string): string;
  /** Makes a branch in a worktree, with one commit when `file` is given. */
  branch(name: string, file?: string, text?: string): Promise<{ worktree: string; tip: string }>;
};

export function gitWorld(root: string): GitWorld {
  const repo = join(root, "quizlab");
  const home = join(root, "home");
  mkdirSync(repo, { recursive: true });
  mkdirSync(join(home, "bin"), { recursive: true });
  writeFileSync(join(home, "bin/pomade-git"), `#!/bin/sh\nexec "${process.execPath}" "${POMADE_GIT}" "$@"\n`, { mode: 0o755 });
  const env = { PATH: process.env.PATH ?? "", HOME: home, POMADE_HOME: home, POMADE_USER_DATA: join(root, "ud"), GIT_CONFIG_GLOBAL: join(home, "gitconfig") };
  writeFileSync(join(home, "gitconfig"), "[user]\n\tname = Nora\n\temail = nora@example.com\n[init]\n\tdefaultBranch = main\n");
  const run = (args: string[], folder = repo): string => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8", env }).trim();
  const commit = (folder: string, file: string, text: string, message = `feat: write ${file}`): string => {
    writeFileSync(join(folder, file), text);
    run(["add", file], folder);
    run(["commit", "-qm", message], folder);
    return run(["rev-parse", "HEAD"], folder);
  };
  run(["init", "-q"]);
  commit(repo, "quiz.md", "One\n", "chore: start the quiz");
  const git = gitOf(env);
  return {
    git,
    repo: realpathSync(repo),
    home,
    run,
    commit,
    async branch(name, file, text = "Tick\n") {
      const made = await git.worktree(repo, name);
      if (!made.ok) throw new Error(made.reason);
      if (file !== undefined) commit(made.worktree, file, text);
      return { worktree: made.worktree, tip: run(["rev-parse", name]) };
    },
  };
}
