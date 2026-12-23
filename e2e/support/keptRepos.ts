// Real git repositories in a test's workspace, with work in them as the engine keeps it when a task is discarded: one
// commit under a hidden name of its own.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The settings of the user of this Mac play no part. */
export const gitEnv = (workspace: string): NodeJS.ProcessEnv => ({ PATH: process.env.PATH ?? "", HOME: join(workspace, "home"), GIT_CONFIG_GLOBAL: join(workspace, "home/gitconfig"), GIT_CONFIG_NOSYSTEM: "1" });

export function keptRepos(workspace: string) {
  const env = gitEnv(workspace);
  const run = (root: string, args: string[], at?: number): string => execFileSync("git", ["-C", join(workspace, root), ...args], { encoding: "utf8", env: { ...env, ...(at === undefined ? {} : { GIT_COMMITTER_DATE: `${Math.round(at / 1000)} +0000` }) } }).trim();
  mkdirSync(join(workspace, "home"), { recursive: true });
  writeFileSync(join(workspace, "home/gitconfig"), "[user]\n\tname = Nora\n\temail = nora@example.com\n[init]\n\tdefaultBranch = main\n");
  return {
    run,
    make(root: string): void {
      mkdirSync(join(workspace, root), { recursive: true });
      run(root, ["init", "-q"]);
      run(root, ["commit", "-qm", "chore: start", "--allow-empty"]);
    },
    /** Keeps work of a task that was discarded `at`; the commit. */
    keep(root: string, task: string, at: number): string {
      const commit = run(root, ["commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", `keep work of task ${task}`], at);
      run(root, ["update-ref", `refs/infinitary/kept/${task}`, commit]);
      return commit;
    },
    branches: (root: string): string[] => run(root, ["for-each-ref", "--format=%(refname:short)", "refs/heads/"]).split("\n"),
  };
}
