// What Crew asks git about a project's repository, and what it has `pomade-git` do there: the command
// Pomade installs beside Crew's own (Pomade's `docs/contracts/git-operations.md`). The one change made
// here is `discard`, since `pomade-git` removes no branch whose work is not in main. Nothing here pushes, and
// nothing is forced. In a project that delivers through pull requests the repository also has refs under
// `refs/pomade-crew/`, no branches: what Crew last sent of each branch, kept by `github/branch.ts` until the task
// closes.

import { execFile } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";

import { pomadeHome } from "pomade-kit/node";
import { type GitBranchResult, HOME_FILES, isGitBranchOutput } from "pomade-kit/protocol";

/** Longer than `pomade-git` waits for another operation in the repository (30 s). */
const POMADE_GIT_MS = 120_000;
const GIT_MS = 10_000;

export type Ran = { code: number | null; stdout: string; stderr: string };

export function run(command: string, args: string[], { timeout, env }: { timeout: number; env: NodeJS.ProcessEnv }): Promise<Ran> {
  return new Promise((done) => {
    execFile(command, args, { timeout, env, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      // `code` is a word when the command could not be run at all.
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : null;
      done({ code, stdout, stderr: stderr || (error?.message ?? "") });
    });
  });
}

export type Done<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

/**
 * Why `pomade-git` left a repository as it was. `agents`: an agent is in a folder the operation would change;
 * `busy`: another operation holds the repository; both pass by themselves. `conflict`: the branch and main
 * changed the same lines of `files`. `refused`: anything else, such as uncommitted changes on main.
 */
export type NotDone = { ok: false; why: "agents" | "busy" | "conflict" | "refused"; reason: string; files: string[] };

export type Git = {
  /** Why a folder cannot be a project crewmates work in: it is not the top of a repository's own checkout. */
  repoProblem(folder: string): Promise<string | undefined>;
  /**
   * The name of the repository that tracks a folder which has none of its own; undefined when none does. As for Pomade,
   * a repository around it that ignores it does not.
   */
  trackedBy(folder: string): Promise<string | undefined>;
  /** Every branch name in use here, a remote's without the remote's name. */
  branches(repo: string): Promise<string[]>;
  /** Makes a branch from main and its worktree; a failure leaves neither unless the reason says so. */
  worktree(repo: string, branch: string): Promise<Done<{ worktree: string }>>;
  /** Removes a branch whose work is in main, and its worktree; one that is gone already is done. */
  remove(repo: string, branch: string): Promise<{ ok: true } | NotDone>;
  /** The full name of the repository's main branch. */
  main(repo: string): Promise<string>;
  /** The commit a branch is at; undefined when there is no such branch. */
  version(repo: string, branch: string): Promise<string | undefined>;
  /** How many files in a checkout or a worktree have changes that are not committed, new files included. */
  uncommitted(folder: string): Promise<number>;
  /** Every file in a checkout or a worktree but the ignored ones, by its path there; one that was deleted may be among them. */
  files(folder: string): Promise<string[]>;
  /** How many commits the branch has that main does not. */
  ahead(repo: string, branch: string): Promise<number>;
  /** The messages of those commits, the oldest first, merges left out; without the commits `besides` has as well. */
  messages(repo: string, branch: string, besides?: string): Promise<string[]>;
  /** Whether a commit is in the main branch; undefined when the repository has no such commit. */
  isOnMain(repo: string, commit: string): Promise<boolean | undefined>;
  /** The parents of a commit. */
  parents(repo: string, commit: string): Promise<string[]>;
  /**
   * Puts the branch's work on main as one commit with this message. A branch that landed already is done, with
   * the commit it landed as. A failure leaves main and its files as they were.
   */
  merge(repo: string, branch: string, message: string): Promise<{ ok: true; commit: string | null } | NotDone>;
  /**
   * Drops a branch at `tip` with its worktree, whether or not its work is in main. A worktree with changes that
   * are not committed, and a branch that is at another commit, are left as they are. The commits stay in the
   * repository until git clears them away.
   */
  discard(repo: string, branch: string, tip: string): Promise<Done>;
};

export function gitOf(env: NodeJS.ProcessEnv = process.env): Git {
  const git = (repo: string, ...args: string[]): Promise<Ran> => run("git", ["-C", repo, ...args], { timeout: GIT_MS, env });
  const pomadeGit = async (op: "worktree" | "merge" | "remove", repo: string, branch: string, ...flags: string[]): Promise<{ ok: true; result: GitBranchResult } | NotDone> => {
    const command = join(pomadeHome(env), HOME_FILES.bin, "pomade-git");
    const { code, stdout, stderr } = await run(command, [op, repo, branch, ...flags, "--json"], { timeout: POMADE_GIT_MS, env });
    let output: unknown;
    try {
      output = JSON.parse(stdout);
    } catch {
      output = undefined;
    }
    const [result] = isGitBranchOutput(output) ? output.results : [];
    if (!result) {
      const said = stderr.trim().split("\n")[0];
      return { ok: false, why: "refused", files: [], reason: `pomade-git ${op} did not answer as Crew expects${code === null ? "" : ` (exit code ${code})`}${said ? `: ${said}` : ""}.` };
    }
    if (result.status === "done") return { ok: true, result };
    const skipped = result.status === "skipped";
    const agents = result.steps.find(({ step, outcome }) => step === "agents" && outcome === "skipped");
    return {
      ok: false,
      why: skipped ? (agents ? "agents" : "busy") : result.conflicts.length > 0 ? "conflict" : "refused",
      reason: `pomade-git ${op} ${skipped ? "did nothing" : "failed"}: ${agents?.detail ?? result.reason ?? "it gave no reason"}`,
      files: result.conflicts,
    };
  };
  const asked = async (what: string, repo: string, ...args: string[]): Promise<string> => {
    const { code, stdout, stderr } = await git(repo, ...args);
    if (code !== 0) throw new Error(`git could not ${what} in ${repo}: ${stderr.trim()}`);
    return stdout;
  };
  const versionOf = async (repo: string, branch: string): Promise<string | undefined> => {
    const { code, stdout, stderr } = await git(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`);
    if (code === 0) return stdout.trim();
    if (code === 1) return undefined;
    throw new Error(`git could not read the branch ${branch} of ${repo}: ${stderr.trim()}`);
  };
  /** Its main branch, found as `pomade-git` finds it. */
  const mainOf = async (repo: string): Promise<string> => ((await versionOf(repo, "main")) === undefined ? "refs/heads/master" : "refs/heads/main");
  const worktreeOf = async (repo: string, branch: string): Promise<string | undefined> => {
    const entry = (await asked("list the worktrees", repo, "worktree", "list", "--porcelain", "-z")).split("\0\0").find((each) => each.split("\0").includes(`branch refs/heads/${branch}`));
    return entry?.split("\0")[0]?.replace(/^worktree /, "");
  };
  /** The commit a branch that is at `tip` landed as, from `pomade-git`'s own record. */
  const landedAs = async (repo: string, branch: string, tip: string | undefined): Promise<string | null> => {
    try {
      const common = (await asked("find its folder", repo, "rev-parse", "--path-format=absolute", "--git-common-dir")).trim();
      const landings = JSON.parse(readFileSync(join(common, "pomade-landings.json"), "utf8")) as { branch?: unknown; tip?: unknown; commit?: unknown }[];
      const found = landings.find((each) => each.branch === branch && each.tip === tip)?.commit;
      return typeof found === "string" ? found : null;
    } catch {
      return null;
    }
  };
  return {
    async repoProblem(folder) {
      const { code, stdout } = await git(folder, "rev-parse", "--show-toplevel", "--absolute-git-dir", "--path-format=absolute", "--git-common-dir");
      // Not run at all: that says nothing of the folder.
      if (code === null) throw new Error(`git could not look into ${folder}.`);
      const [top = "", own = "", common = ""] = stdout.trimEnd().split("\n");
      if (code !== 0) return `${folder} is in no git repository.`;
      if (realpathSync(top) !== realpathSync(folder)) return `${folder} is a folder inside the repository ${top}, not a repository of its own.`;
      return own === common ? undefined : `${folder} is itself a worktree.`;
    },
    async trackedBy(folder) {
      const { code, stdout } = await git(folder, "rev-parse", "--show-toplevel");
      const top = stdout.trim();
      if (code !== 0 || top === "" || realpathSync(top) === realpathSync(folder)) return undefined;
      return (await git(top, "check-ignore", "-q", "--", folder)).code === 0 ? undefined : basename(top);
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
      if ((await versionOf(repo, branch)) === undefined) return { ok: true };
      const removed = await pomadeGit("remove", repo, branch);
      return removed.ok ? { ok: true } : removed;
    },
    main: mainOf,
    version: versionOf,
    uncommitted: async (folder) => (await asked("read the changes", folder, "status", "--porcelain", "-z", "--no-renames")).split("\0").filter((entry) => entry !== "").length,
    files: async (folder) => [...new Set((await asked("list the files", folder, "ls-files", "--cached", "--others", "--exclude-standard", "-z")).split("\0").filter((path) => path !== ""))],
    ahead: async (repo, branch) => Number(await asked("count the commits", repo, "rev-list", "--count", `${await mainOf(repo)}..refs/heads/${branch}`)),
    messages: async (repo, branch, besides) =>
      (await asked("read the commits", repo, "log", "--reverse", "--no-merges", "-z", "--format=%B", `${await mainOf(repo)}..refs/heads/${branch}`, ...(besides === undefined ? [] : [`^${besides}`])))
        .split("\0")
        .map((message) => message.trim())
        .filter((message) => message !== ""),
    async isOnMain(repo, commit) {
      if ((await git(repo, "rev-parse", "--verify", "--quiet", `${commit}^{commit}`)).code !== 0) return undefined;
      return (await git(repo, "merge-base", "--is-ancestor", commit, await mainOf(repo))).code === 0;
    },
    parents: async (repo, commit) => (await asked("read a commit", repo, "rev-list", "--parents", "-n", "1", commit)).trim().split(" ").slice(1),
    async merge(repo, branch, message) {
      const tip = await versionOf(repo, branch);
      const merged = await pomadeGit("merge", repo, branch, "--message", message);
      return merged.ok ? { ok: true, commit: merged.result.commit ?? (await landedAs(repo, branch, tip)) } : merged;
    },
    async discard(repo, branch, tip) {
      const now = await versionOf(repo, branch);
      if (now === undefined) return { ok: true };
      if (now !== tip) return { ok: false, reason: `The branch ${branch} is at ${now.slice(0, 7)}, not at ${tip.slice(0, 7)}.` };
      const worktree = await worktreeOf(repo, branch);
      if (worktree !== undefined) {
        const { code, stderr } = await git(repo, "worktree", "remove", worktree);
        if (code !== 0) return { ok: false, reason: `git did not remove the worktree ${worktree}: ${stderr.trim()}` };
      }
      // Only while it is still there: git checks the old value itself.
      const { code, stderr } = await git(repo, "update-ref", "-d", `refs/heads/${branch}`, tip);
      return code === 0 ? { ok: true } : { ok: false, reason: `git did not remove the branch ${branch}: ${stderr.trim()}` };
    },
  };
}
