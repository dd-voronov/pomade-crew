// Takes the copies of private files out of a branch with one commit of Crew's own.

import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { commitOf, CouldNotLook, entries, git } from "./look.ts";
import type { BranchLooked } from "./privateCopies.ts";

export type TakenOut =
  /** `head` is the branch's last commit now: Crew's, or the one looked at when there was nothing to take out. */
  | { ok: true; head: string }
  /**
   * The branch is as it was. `busy`: the worktree has uncommitted work, or stands on no branch; `behind`: the branch has moved since the look;
   * `git`: git failed.
   */
  | { ok: false; cause: "busy" | "behind" | "git"; reason: string };

/** It names no file: a message is pushed with its commit, and a private file's name may be private itself. */
const MESSAGE = "Leave out copies of private files\n";

/** The commit is Crew's, and is made in a repository with no git identity too. */
const CREW = { GIT_AUTHOR_NAME: "Pomade Crew", GIT_AUTHOR_EMAIL: "pomade-crew@localhost", GIT_COMMITTER_NAME: "Pomade Crew", GIT_COMMITTER_EMAIL: "pomade-crew@localhost" };

/**
 * A new file is removed, and one that replaced main's gets the content main had where the branch left it. The
 * commit is made beside the worktree and the branch then moves forward to it, which git does whole or not at
 * all: work the crewmate saves or commits meanwhile makes it refuse, and is neither lost nor committed.
 */
export async function takeOut(worktree: string, { head, from, copies }: BranchLooked): Promise<TakenOut> {
  const index = join(tmpdir(), `crew-index-${randomUUID()}`);
  try {
    // Untracked files are looked for whatever the project's settings say.
    const changed = entries(await git(worktree, ["status", "--porcelain", "-z", "--untracked-files=normal"]));
    if (changed.length > 0) return { ok: false, cause: "busy", reason: `${worktree} has uncommitted work.` };
    if ((await git(worktree, ["rev-parse", "--symbolic-full-name", "HEAD"])).toString().trim() === "HEAD") return { ok: false, cause: "busy", reason: `${worktree} is on no branch.` };
    if ((await commitOf(worktree, "HEAD")) !== head) return { ok: false, cause: "behind", reason: `The branch in ${worktree} has moved since Crew looked at it.` };
    if (copies.length === 0) return { ok: true, head };

    const before = new Map<string, string>();
    for (const entry of entries(await git(worktree, ["ls-tree", "-r", "-z", "--full-tree", from]))) {
      const [what = "", path = ""] = split(entry, "\t");
      const [mode, , hash] = what.split(" ");
      before.set(path, `${mode} ${hash}`);
    }
    const nothing = `0 ${"0".repeat(head.length)}`;
    const env = { ...CREW, GIT_INDEX_FILE: index };
    await git(worktree, ["read-tree", head], { env });
    await git(worktree, ["update-index", "-z", "--index-info"], { env, input: copies.map(({ path }) => `${before.get(path) ?? nothing}\t${path}\0`).join("") });
    const tree = (await git(worktree, ["write-tree"], { env })).toString().trim();
    const touched = entries(await git(worktree, ["diff-tree", "-r", "-z", "--name-only", "--no-renames", head, tree]));
    // A name git and Crew read differently would be left in without a word.
    if (touched.length !== copies.length) return { ok: false, cause: "git", reason: `git could not take every copy out of the branch in ${worktree}.` };
    const commit = (await git(worktree, ["commit-tree", tree, "-p", head, "--no-gpg-sign"], { env, input: MESSAGE })).toString().trim();
    await git(worktree, ["merge", "--ff-only", "--no-autostash", "--no-verify-signatures", "--quiet", commit]);
    return { ok: true, head: commit };
  } catch (error) {
    if (error instanceof CouldNotLook) return { ok: false, cause: "git", reason: error.answer.reason };
    throw error;
  } finally {
    await rm(index, { force: true });
  }
}

function split(text: string, at: string): [string, string] {
  const place = text.indexOf(at);
  return [text.slice(0, place), text.slice(place + at.length)];
}
