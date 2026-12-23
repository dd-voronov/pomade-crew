// A commit of Crew's own on top of a crewmate's branch: some files get another content, or go.

import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { commitOf, CouldNotLook, entries, git } from "./look.ts";

/** What a commit has at a path: a content by its hash, with the file's mode, or nothing. */
export type FileState = { path: string; blob?: { mode: string; hash: string } };

export type Committed =
  /** `head` is the branch's last commit now: Crew's, or the one it was at when the files are so already. */
  | { ok: true; head: string }
  /**
   * The branch is as it was. `busy`: the worktree has uncommitted work, or stands on no branch; `behind`: the
   * branch is at another commit than the caller knows; `git`: git failed.
   */
  | { ok: false; cause: "busy" | "behind" | "git"; reason: string };

/** They name no file: a message is pushed with its commit, and a private file's name may be private itself. */
export const TAKE_OUT = "Leave out copies of private files";
export const PUT_BACK = "Put back files on the Owner's word";

/** Whether a commit's message is one of Crew's own, which says nothing of the work. */
export const isCrewCommit = (message: string): boolean => message.trim() === TAKE_OUT || message.trim() === PUT_BACK;

/** The commit is Crew's, and is made in a repository with no git identity too. */
const AUTHOR = { name: "Pomade Crew", email: "pomade-crew@localhost" };
const byCrew = (date: string): NodeJS.ProcessEnv => ({
  GIT_AUTHOR_NAME: AUTHOR.name,
  GIT_AUTHOR_EMAIL: AUTHOR.email,
  GIT_AUTHOR_DATE: date,
  GIT_COMMITTER_NAME: AUTHOR.name,
  GIT_COMMITTER_EMAIL: AUTHOR.email,
  GIT_COMMITTER_DATE: date,
});

const same = (a: FileState["blob"], b: FileState["blob"]): boolean => a?.hash === b?.hash && a?.mode === b?.mode;

const NAMED = 5;
/** The files of `git status --porcelain -z`; the old name of a renamed one is an entry with no state before it. */
const namesOf = (changed: readonly string[]): string => {
  const paths = changed.flatMap((entry) => (/^[ A-Z?!]{2} (.+)$/s.exec(entry)?.[1] ?? []));
  return `${paths.slice(0, NAMED).join(", ")}${paths.length > NAMED ? ` and ${paths.length - NAMED} more` : ""}`;
};

/** The files of a commit by their paths. */
export async function filesAt(worktree: string, commit: string): Promise<Map<string, NonNullable<FileState["blob"]>>> {
  const files = new Map<string, NonNullable<FileState["blob"]>>();
  for (const entry of entries(await git(worktree, ["ls-tree", "-r", "-z", "--full-tree", commit]))) {
    const tab = entry.indexOf("\t");
    const [mode = "", , hash = ""] = entry.slice(0, tab).split(" ");
    files.set(entry.slice(tab + 1), { mode, hash });
  }
  return files;
}

/**
 * Gives `files` the state named in one commit on top of `head`. The commit is made beside the worktree and the
 * branch then moves forward to it, which git does whole or not at all: work the crewmate saves or commits
 * meanwhile makes it refuse, and is neither lost nor committed. The commit has its parent's date, so the same
 * call makes the same commit: asked again after a stop, it finds the branch there and adds none.
 */
export async function crewCommit(worktree: string, head: string, files: readonly FileState[], message: string): Promise<Committed> {
  const index = join(tmpdir(), `crew-index-${randomUUID()}`);
  try {
    // Untracked files are looked for whatever the project's settings say.
    const changed = entries(await git(worktree, ["status", "--porcelain", "-z", "--untracked-files=normal"]));
    if (changed.length > 0) return { ok: false, cause: "busy", reason: `${worktree} has uncommitted work: ${namesOf(changed)}.` };
    if ((await git(worktree, ["rev-parse", "--symbolic-full-name", "HEAD"])).toString().trim() === "HEAD") return { ok: false, cause: "busy", reason: `${worktree} is on no branch.` };
    const now = await commitOf(worktree, "HEAD");
    const commit = await made(worktree, index, head, files, message);
    if (now === commit) return { ok: true, head: commit };
    if (now !== head) return { ok: false, cause: "behind", reason: `The branch in ${worktree} has moved since Crew looked at it.` };
    await git(worktree, ["merge", "--ff-only", "--no-autostash", "--no-verify-signatures", "--quiet", commit]);
    return { ok: true, head: commit };
  } catch (error) {
    if (error instanceof CouldNotLook) return { ok: false, cause: "git", reason: error.answer.reason };
    throw error;
  } finally {
    await rm(index, { force: true });
  }
}

/** The commit, on no branch yet; `head` itself when there is nothing to change. */
async function made(worktree: string, index: string, head: string, files: readonly FileState[], message: string): Promise<string> {
  const there = await filesAt(worktree, head);
  const differ = files.filter(({ path, blob }) => !same(there.get(path), blob));
  if (differ.length === 0) return head;
  const env = { ...byCrew((await git(worktree, ["show", "-s", "--format=%ct +0000", head])).toString().trim()), GIT_INDEX_FILE: index };
  await git(worktree, ["read-tree", head], { env });
  const lines = differ.map(({ path, blob }) => `${blob?.mode ?? "0"} ${blob?.hash ?? "0".repeat(head.length)}\t${path}\0`);
  await git(worktree, ["update-index", "-z", "--index-info"], { env, input: lines.join("") });
  const tree = (await git(worktree, ["write-tree"], { env })).toString().trim();
  const touched = entries(await git(worktree, ["diff-tree", "-r", "-z", "--name-only", "--no-renames", head, tree]));
  // A name git and Crew read differently would be left as it was without a word.
  if (touched.length !== differ.length) throw new CouldNotLook("git", `git could not change every file it should in ${worktree}.`);
  return (await git(worktree, ["commit-tree", tree, "-p", head, "--no-gpg-sign"], { env, input: `${message}\n` })).toString().trim();
}
