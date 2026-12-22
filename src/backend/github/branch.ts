// The branch of a pull request on GitHub: what Crew sends there, and taking it away again.
//
// Crew never sends a crewmate's own commits: a file taken out of the last one would still be in those before
// it. It sends versions, each one commit of its own with the tree it is given. The first stands on the base
// branch; a later one stands on the version before it, so a push only ever adds a commit and is never forced,
// and the pull request shows one commit a version.
//
// The last version is kept in a ref of the repository, written before the push. The branch on GitHub is
// Crew's own while its tip is that version or one before it; any other tip somebody else pushed, and Crew
// touches it no more.
//
// When the base branch on GitHub has moved on since the crewmate started, a version still stands where the
// crewmate's branch left it: the pull request shows the crewmate's changes alone and merges while nothing
// conflicts. A conflict, or a rule that wants the branch up to date, is for the crewmate: once its branch has
// GitHub's base branch in it, the next version has that as a second parent.

import { type Answer, type Refusal, refuse } from "./refusals.ts";
import type { Place, Repository } from "./repository.ts";
import { outageOf, type Ran, type Runner, saidIn } from "./run.ts";

const sentRef = (branch: string): string => `refs/pomade-crew/sent/${branch}`;
const baseRef = (branch: string): string => `refs/pomade-crew/base/${branch}`;

export type Version = {
  /** The commit to push: the pull request's head once it is there. */
  commit: string;
  /** The base branch on GitHub as it was just fetched. A push sends what `commit` has and this has not. */
  base: string;
};

export type VersionInput = {
  branch: string;
  /** The commit whose tree is sent: the crewmate's branch, private files already taken out. */
  source: string;
  /** The local branch crewmates start from. */
  main: string;
  /** The commit's message, asked for once `base` is fetched, so that it can tell the work from what is there already. */
  text: (base: string) => Promise<{ subject: string; body: string }>;
};

/** What a push or a fetch that failed says of the reason, when the host is not simply out of reach. */
export function transferRefusal(ran: Ran, { host }: Repository, doing: string): Refusal {
  const outage = outageOf(ran, host);
  if (outage) return outage;
  if (/Permission denied \(|could not read (?:Username|Password)|Host key verification failed|Authentication failed/.test(ran.stderr)) return refuse.gitSignedOut(host);
  return refuse.gitFailed(doing, ran.stderr.split("\n").find((line) => /^(?:fatal|error): /.test(line))?.replace(/^\w+: /, "") ?? saidIn(ran));
}

export const sayIn =
  ({ git }: Pick<Runner, "git">, repo: string) =>
  async (...args: string[]): Promise<string | undefined> => {
    const { code, stdout } = await git(repo, args);
    return code === 0 ? stdout.trim() : undefined;
  };

/** The commit a branch is at in a repository on GitHub; null when it is not there. */
export async function tipOn({ transfer }: Pick<Runner, "transfer">, repo: string, at: Place["from"], branch: string): Promise<Answer<{ tip: string | null }>> {
  const listed = await transfer(repo, at.address, ["ls-remote", at.address, `refs/heads/${branch}`]);
  if (listed.code !== 0) return transferRefusal(listed, at, "read the branches on GitHub");
  return { ok: true, tip: listed.stdout.split("\n").find((line) => line.endsWith(`\trefs/heads/${branch}`))?.split("\t")[0] ?? null };
}

/** What the repository itself knows of the versions Crew made; GitHub is not asked. */
export function versionsOf(runner: Pick<Runner, "git">, repo: string) {
  const said = sayIn(runner, repo);
  return {
    /** The version of a branch made last; undefined when Crew made none, or has forgotten the branch. */
    last: (branch: string): Promise<string | undefined> => said("rev-parse", "--verify", "--quiet", sentRef(branch)),
    /** Whether a version has the very files of `source`. */
    async holds(version: string, source: string): Promise<boolean> {
      const tree = await said("rev-parse", "--verify", "--quiet", `${version}^{tree}`);
      return tree !== undefined && tree === (await said("rev-parse", "--verify", "--quiet", `${source}^{tree}`));
    },
    /** Takes away what Crew keeps of the branch here. */
    async forget(branch: string): Promise<void> {
      for (const ref of [sentRef(branch), baseRef(branch)]) await runner.git(repo, ["update-ref", "-d", ref]);
    },
  };
}

export function branchOf(runner: Runner, repo: string, { from, into, base }: Place) {
  const { git, transfer } = runner;
  const said = sayIn(runner, repo);
  const versions = versionsOf(runner, repo);
  const isIn = async (commit: string, tip: string): Promise<boolean> => (await git(repo, ["merge-base", "--is-ancestor", commit, tip])).code === 0;

  /** The branch's tip on GitHub, null when it is not there, and whether Crew pushed it. */
  const onGitHub = async (branch: string): Promise<Answer<{ tip: string | null; sent: string | undefined }>> => {
    const listed = await tipOn(runner, repo, from, branch);
    if (!listed.ok) return listed;
    const { tip } = listed;
    const sent = await versions.last(branch);
    const isCrews = tip === null || (sent !== undefined && (await isIn(tip, sent)) && !(await isIn(tip, baseRef(branch))));
    if (!isCrews) return refuse.branchMoved(branch);
    return { ok: true, tip, sent };
  };

  /** The base branch on GitHub, fetched now into a ref of this branch's own. */
  const fetchedBase = async (branch: string): Promise<Answer<{ commit: string }>> => {
    const fetched = await transfer(repo, into.address, ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", into.address, `+refs/heads/${base}:${baseRef(branch)}`]);
    if (fetched.code !== 0) return transferRefusal(fetched, into, `fetch ${base}`);
    const commit = await said("rev-parse", "--verify", baseRef(branch));
    return commit === undefined ? refuse.gitFailed(`read ${base}`, "the fetched branch is not there") : { ok: true, commit };
  };

  return {
    /** Makes the version to push, pushing nothing. The same work makes the same version, so a send that was cut short goes on. */
    async version({ branch, source, main, text }: VersionInput): Promise<Answer<{ version: Version }>> {
      const fetched = await fetchedBase(branch);
      if (!fetched.ok) return fetched;
      const theirs = fetched.commit;
      const local = await said("merge-base", source, `refs/heads/${main}`);
      if (local === undefined) return refuse.gitFailed("find where the branch left main", `${main} and the branch have no commit in common`);
      const unpushed = await said("rev-list", "--count", local, `^${theirs}`);
      if (unpushed === undefined) return refuse.gitFailed("compare the branch with GitHub", `it could not count the commits of ${main}`);
      if (unpushed !== "0") return refuse.baseNotPushed(Number(unpushed), main, base);
      const stand = await said("merge-base", source, theirs);
      const tree = await said("rev-parse", "--verify", `${source}^{tree}`);
      if (stand === undefined || tree === undefined) return refuse.gitFailed("read the branch", `${source} has no commit in common with ${base} on GitHub`);
      const there = await onGitHub(branch);
      if (!there.ok) return there;
      const { tip, sent } = there;
      if (tree === (await said("rev-parse", `${stand}^{tree}`))) return refuse.noChanges(base);

      const treeOf = (commit: string): Promise<string | undefined> => said("rev-parse", `${commit}^{tree}`);
      const isOnBase = tip !== null && (await isIn(stand, tip));
      const parents = tip === null ? [stand] : isOnBase ? [tip] : [tip, stand];
      const isMade = async (commit: string): Promise<boolean> => (await said("rev-list", "--parents", "--max-count=1", commit)) === [commit, ...parents].join(" ") && (await treeOf(commit)) === tree;
      let commit: string;
      if (tip !== null && isOnBase && (await treeOf(tip)) === tree) commit = tip;
      else if (sent !== undefined && (await isMade(sent))) commit = sent;
      else {
        const { subject, body } = await text(theirs);
        const made = await git(repo, ["commit-tree", tree, ...parents.flatMap((parent) => ["-p", parent]), "-F", "-"], `${subject}\n\n${body}`.trimEnd() + "\n");
        if (made.code !== 0) return refuse.gitFailed("make the commit to push", saidIn(made));
        commit = made.stdout.trim();
      }
      const kept = await git(repo, ["update-ref", sentRef(branch), commit]);
      return kept.code === 0 ? { ok: true, version: { commit, base: theirs } } : refuse.gitFailed("keep the commit to push", saidIn(kept));
    },

    /** Pushes the version made last, and nothing else. It is there already: done. */
    async push(branch: string, { commit }: Pick<Version, "commit">): Promise<Answer<object>> {
      if ((await versions.last(branch)) !== commit) throw new Error(`${commit} is not the last version made of ${branch}`);
      const ran = await transfer(repo, from.address, ["push", "--porcelain", "--no-follow-tags", "--recurse-submodules=check", from.address, `${commit}:refs/heads/${branch}`]);
      if (ran.code === 0) return { ok: true };
      if (/\[rejected\] \((?:non-fast-forward|fetch first)\)/.test(ran.stdout)) return refuse.branchMoved(branch);
      if (/The requested URL returned error: 403|Permission to \S+ denied/i.test(ran.stderr)) return refuse.noPush(`${from.owner}/${from.name}`);
      const refused = /\[remote rejected\] \((.+)\)/.exec(ran.stdout)?.[1];
      if (refused === undefined) return transferRefusal(ran, from, "push the branch");
      const words = [...ran.stderr.matchAll(/^remote: (.*)$/gm)].map(([, line = ""]) => line.trim()).filter((line) => /\w/.test(line));
      return refuse.hostRefused("take the push", [refused, ...words.slice(0, 6)].join(". "));
    },

    /** Takes the branch off GitHub when all of it is Crew's, and forgets it here. It is gone already: done. */
    async remove(branch: string): Promise<Answer<object>> {
      const there = await onGitHub(branch);
      if (!there.ok) return there;
      if (there.tip !== null) {
        // Not a forced push: the lease makes GitHub refuse when the tip is no longer the one just read.
        const ran = await transfer(repo, from.address, ["push", "--porcelain", `--force-with-lease=refs/heads/${branch}:${there.tip}`, from.address, `:refs/heads/${branch}`]);
        if (ran.code !== 0) return /\(stale info\)/.test(ran.stdout) ? refuse.branchMoved(branch) : transferRefusal(ran, from, "remove the branch on GitHub");
      }
      await versions.forget(branch);
      return { ok: true };
    },

    /**
     * Moves a branch just made from the local main on to GitHub's base branch, in its worktree. One that stands on
     * commits GitHub does not have stays where it is.
     */
    async startFromBase(branch: string, worktree: string): Promise<Answer<object>> {
      const fetched = await fetchedBase(branch);
      if (!fetched.ok) return fetched;
      const tip = await said("rev-parse", "--verify", `refs/heads/${branch}`);
      if (tip === undefined || !(await isIn(tip, fetched.commit))) return { ok: true };
      const moved = await git(worktree, ["merge", "--quiet", "--ff-only", fetched.commit]);
      return moved.code === 0 ? { ok: true } : refuse.gitFailed(`bring ${base} into the branch`, saidIn(moved));
    },
  };
}
