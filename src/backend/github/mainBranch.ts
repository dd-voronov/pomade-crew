// The local main beside the branch on GitHub a pull request goes into: how far the two are apart, and moving the
// local one forward.
//
// GitHub's branch is fetched into no ref: the commits are here once they are fetched, and a check that is
// refused or cut short leaves nothing behind. So two checks at once share nothing either.

import { existsSync } from "node:fs";

import { sayIn, tipOn, transferRefusal } from "./branch.ts";
import { type Answer, refuse } from "./refusals.ts";
import type { Place } from "./repository.ts";
import type { Ran, Runner } from "./run.ts";

export type Standing = {
  /** How many commits the local main has that GitHub's branch has not. */
  ahead: number;
  /** How many it lacks. */
  behind: number;
  /** GitHub's branch as it was just fetched. */
  commit: string;
};

const NAMED = 5;

/** Why git moved nothing: the files in the way by name, else its own first words. */
function reasonOf({ stderr }: Ran, folder: string): string {
  const lines = stderr.split("\n");
  // Git names each of them on a line of its own, behind a tab.
  const files = lines.filter((line) => line.startsWith("\t")).map((line) => line.trim());
  if (files.length > 0) return `files in ${folder} are in the way: ${files.slice(0, NAMED).join(", ")}${files.length > NAMED ? ` and ${files.length - NAMED} more` : ""}`;
  return (lines.find((line) => /^(?:fatal|error): /.test(line)) ?? "").replace(/^\w+: /, "");
}

export function mainBranchOf(runner: Runner, repo: string, { into, base }: Pick<Place, "into" | "base">) {
  const { git, transfer } = runner;
  const said = sayIn(runner, repo);
  return {
    /** Compares the local branch `main` with GitHub's, fetched now. Nothing of the repository's own is changed. */
    async standing(main: string): Promise<Answer<Standing>> {
      const own = await said("rev-parse", "--verify", "--quiet", `refs/heads/${main}^{commit}`);
      if (own === undefined) return refuse.gitFailed("find the project's main branch", `there is no branch ${main} on this computer`);
      const there = await tipOn(runner, repo, into, base);
      if (!there.ok) return there;
      const commit = there.tip;
      if (commit === null) return refuse.gitFailed(`read ${base} on GitHub`, "the branch is not there");
      if (commit === own) return { ok: true, ahead: 0, behind: 0, commit };
      const fetched = await transfer(repo, into.address, ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", into.address, `refs/heads/${base}`]);
      if (fetched.code !== 0) return transferRefusal(fetched, into, `fetch ${base}`);
      const counted = /^(\d+)\t(\d+)$/.exec((await said("rev-list", "--left-right", "--count", `${own}...${commit}`)) ?? "");
      if (!counted) return refuse.gitFailed(`compare ${main} with GitHub's ${base}`, "it could not count the commits between them");
      return { ok: true, ahead: Number(counted[1]), behind: Number(counted[2]), commit };
    },

    /**
     * Moves the local branch `main` forward to `commit`, with the files of the folder it is checked out in. Git does
     * all of it or nothing: a file there that is changed, new or ignored and that the move would touch stops it.
     */
    async pull(main: string, commit: string): Promise<Answer<object>> {
      const folder = await said("for-each-ref", "--format=%(worktreepath)", `refs/heads/${main}`);
      // The flags outweigh the person's own settings, which may put changed files aside and back, or squash. Through
      // `transfer`, since writing the files may load some from the host (Git LFS) and take long.
      const ran =
        folder && existsSync(folder)
          ? await transfer(folder, into.address, ["merge", "--quiet", "--ff-only", "--no-autostash", "--no-squash", "--no-overwrite-ignore", commit])
          : // Git itself refuses here when the branch only moves by force, or a rebase or a folder that is away holds it. A
            // commit no ref names is fetched by version 2 of its protocol alone.
            await git(repo, ["-c", "protocol.version=2", "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", ".", `${commit}:refs/heads/${main}`]);
      // The branch says whether it moved, and not the exit code: another start may have moved it meanwhile.
      const isThere = (await git(repo, ["merge-base", "--is-ancestor", commit, `refs/heads/${main}`])).code === 0;
      return isThere ? { ok: true } : refuse.gitFailed(`move ${main} forward`, reasonOf(ran, folder || repo));
    },
  };
}
