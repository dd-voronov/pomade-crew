// What Crew asks git about a project's repository, and what it has `pomade-git` do there: the command
// Pomade installs beside Crew's own (Pomade's `docs/contracts/git-operations.md`). Crew itself changes
// nothing in a repository.

import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";

import { pomadeHome } from "pomade-kit/node";
import { type GitBranchResult, HOME_FILES, isGitBranchOutput } from "pomade-kit/protocol";

/** Longer than `pomade-git` waits for another operation in the repository (30 s). */
const POMADE_GIT_MS = 120_000;
const GIT_MS = 10_000;

type Ran = { code: number | null; stdout: string; stderr: string };

function run(command: string, args: string[], timeout: number): Promise<Ran> {
  return new Promise((done) => {
    execFile(command, args, { timeout, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      // `code` is a word when the command could not be run at all.
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : null;
      done({ code, stdout, stderr: stderr || (error?.message ?? "") });
    });
  });
}

const git = (repo: string, ...args: string[]): Promise<Ran> => run("git", ["-C", repo, ...args], GIT_MS);

export type Done<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

export type Git = {
  /** Why a folder cannot be a project crewmates work in: it is not the top of a repository's own checkout. */
  repoProblem(folder: string): Promise<string | undefined>;
  /** Every branch name in use here, a remote's without the remote's name. */
  branches(repo: string): Promise<string[]>;
  /** Makes a branch from main and its worktree; a failure leaves neither unless the reason says so. */
  worktree(repo: string, branch: string): Promise<Done<{ worktree: string }>>;
  /** Removes a branch with no work of its own, and its worktree; one that is gone already is done. */
  remove(repo: string, branch: string): Promise<Done>;
};

export function gitOf(env: NodeJS.ProcessEnv = process.env): Git {
  const pomadeGit = async (op: "worktree" | "remove", repo: string, branch: string, ...flags: string[]): Promise<Done<{ result: GitBranchResult }>> => {
    const command = join(pomadeHome(env), HOME_FILES.bin, "pomade-git");
    const { code, stdout, stderr } = await run(command, [op, repo, branch, ...flags, "--json"], POMADE_GIT_MS);
    let output: unknown;
    try {
      output = JSON.parse(stdout);
    } catch {
      output = undefined;
    }
    const [result] = isGitBranchOutput(output) ? output.results : [];
    if (!result) {
      const said = stderr.trim().split("\n")[0];
      return { ok: false, reason: `pomade-git ${op} did not answer as Crew expects${code === null ? "" : ` (exit code ${code})`}${said ? `: ${said}` : ""}.` };
    }
    return result.status === "done" ? { ok: true, result } : { ok: false, reason: `pomade-git ${op} ${result.status === "skipped" ? "did nothing" : "failed"}: ${result.reason ?? "it gave no reason"}` };
  };
  return {
    async repoProblem(folder) {
      const { code, stdout } = await git(folder, "rev-parse", "--show-toplevel", "--absolute-git-dir", "--path-format=absolute", "--git-common-dir");
      const [top = "", own = "", common = ""] = stdout.trimEnd().split("\n");
      if (code !== 0) return `${folder} is in no git repository.`;
      if (realpathSync(top) !== realpathSync(folder)) return `${folder} is a folder inside the repository ${top}, not a repository of its own.`;
      return own === common ? undefined : `${folder} is itself a worktree.`;
    },
    async branches(repo) {
      const { code, stdout, stderr } = await git(repo, "for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes");
      if (code !== 0) throw new Error(`git could not list the branches of ${repo}: ${stderr.trim()}`);
      return stdout
        .split("\n")
        .filter((ref) => ref !== "")
        .map((ref) => ref.replace(/^refs\/(heads|remotes\/[^/]+)\//, ""));
    },
    async worktree(repo, branch) {
      const made = await pomadeGit("worktree", repo, branch, "--new");
      if (!made.ok) return made;
      const { worktree } = made.result;
      return worktree === null ? { ok: false, reason: "pomade-git worktree named no folder." } : { ok: true, worktree };
    },
    async remove(repo, branch) {
      const { code } = await git(repo, "show-ref", "--verify", "--quiet", `refs/heads/${branch}`);
      if (code === 1) return { ok: true };
      const removed = await pomadeGit("remove", repo, branch);
      return removed.ok ? { ok: true } : removed;
    },
  };
}
