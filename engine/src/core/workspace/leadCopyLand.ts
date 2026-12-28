import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveCommit } from "./changeReading";
import { git } from "./git";
import { type LocalLanding, requireFolderTakesMerge } from "./localLand";

/** Where a crewmate of a team lead takes its work: the lead's branch, checked out in the lead's own working copy. */
export type LeadCopy = { branch: string; dir: string };

/** What the merges and the host's look at a branch need to know of team leads (`leadBranches`, `orchestrator/chain.ts`). */
export type LeadBranches = {
  /** The lead's branch this task's work goes into; undefined for work that goes anywhere else. */
  goesInto(taskId: string): LeadCopy | undefined;
  /** Whether open work of this lead's crew stands on its branch. */
  hasCrewOn(taskId: string): boolean;
};

/**
 * The merge a lead's working copy is being moved to, by the task it brings.
 * It is written before the first file changes and removed after the last, so
 * what a quit cut off is told apart from the lead's own edits.
 */
const MERGING_REFS = "refs/infinitary/merging/";

/**
 * Merges `head` into the branch a team lead has checked out, and moves the
 * lead's working copy along. The merge is made in the repository first
 * (`merge-tree`, `commit-tree`), so a conflict is found with no file touched;
 * then the copy goes forward to it, which git refuses over anything of the
 * lead's it would write over. It is always a merge commit with the
 * crewmate's commits behind it: what of the crew's is in the lead's branch is
 * told by git's own history. Asked again after a quit, it finishes the move
 * that was cut off, and never merges twice.
 */
export async function landInLeadCopy(input: {
  taskId: string;
  copy: LeadCopy;
  branch: string;
  head: string;
  message: string;
  check: () => void;
}): Promise<{ mode: "fast-forward" | "merge"; landed?: LocalLanding }> {
  const { copy, branch, head } = input;
  const { dir, branch: into } = copy;
  if (!existsSync(dir)) throw new Error(`Your working copy at ${dir} is gone.`);
  if ((await git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "")) !== into)
    throw new Error(`Your working copy is not on ${into}. Check it out first.`);
  await finishMove(dir);
  for (const [ref, what] of Object.entries(UNFINISHED))
    if (await resolveCommit(dir, ref))
      throw new Error(`Your working copy is in the middle of ${what} of your own. Finish or abort it first.`);
  const target = await git(dir, ["rev-parse", "HEAD"]);
  if (await isIn(dir, head, target)) {
    input.check();
    return { mode: "fast-forward" };
  }
  await requireFolderTakesMerge(dir, await git(dir, ["merge-base", target, head]), head).catch(
    (caught: Error) => {
      throw new Error(caught.message.replace(/^The repository/, "Your working copy"));
    },
  );
  const tree = await together(dir, target, head, branch, into);
  const commit = await git(dir, ["commit-tree", tree, "-p", target, "-p", head, "-m", input.message]);
  input.check();
  const mark = `${MERGING_REFS}${input.taskId}`;
  await git(dir, ["update-ref", mark, commit]);
  try {
    await git(dir, ["merge", "--quiet", "--ff-only", "--no-autostash", commit]);
  } catch (caught) {
    // Git looks before it writes: a refusal of its own changed nothing. One that was stopped may have.
    if (typeof (caught as { code?: unknown }).code === "number") await git(dir, ["update-ref", "-d", mark]);
    const said = String((caught as { stderr?: unknown }).stderr ?? "").trim().split("\n")[0];
    throw new Error(
      `Your branch or your files changed while ${branch} was merged, so nothing was merged. Commit what you have and merge again.${said ? ` Git says: ${said}` : ""}`,
    );
  }
  await git(dir, ["update-ref", "-d", mark]);
  return { mode: "merge", landed: { sha: commit, from: target } };
}

/** What git keeps while an operation of the lead's own stands half done. */
const UNFINISHED = { MERGE_HEAD: "a merge", CHERRY_PICK_HEAD: "a cherry-pick", REVERT_HEAD: "a revert" };

/** The tree the two give together; a conflict throws, naming the files. */
async function together(dir: string, target: string, head: string, branch: string, into: string): Promise<string> {
  try {
    const said = await git(dir, ["merge-tree", "--write-tree", "--name-only", "--no-messages", target, head]);
    return said.split("\n")[0] ?? "";
  } catch (caught) {
    const failure = caught as { code?: unknown; stdout?: unknown };
    if (failure.code !== 1) throw caught;
    const files = new Set(String(failure.stdout ?? "").split("\n").slice(1).filter(Boolean));
    throw new Error(
      `Merging ${branch} into ${into} hit a conflict in ${[...files].join(", ")}. Nothing was changed. Have the crewmate merge ${into} into its own branch, settle the conflict there, and show its merge card again.`,
    );
  }
}

/**
 * Finishes a move of this copy that a quit cut off. Every file that differs
 * from the branch must be as the merge has it: then nothing is lost by going
 * all the way. One that is neither is the lead's edit, or was half written,
 * and nobody can tell which, so it is left and named.
 */
async function finishMove(dir: string): Promise<void> {
  const target = await git(dir, ["rev-parse", "HEAD"]);
  const marks = await git(dir, ["for-each-ref", "--format=%(refname) %(objectname)", MERGING_REFS]);
  for (const line of marks.split("\n").filter(Boolean)) {
    const [mark = "", commit = ""] = line.split(" ");
    const parent = await git(dir, ["rev-parse", `${commit}^1`]);
    if (await isIn(dir, commit, target)) await git(dir, ["update-ref", "-d", mark]);
    // Another lead's merge of this project has a parent that is not on this branch.
    if (parent !== target) continue;
    const moved = new Set(await names(dir, ["diff", "--name-only", "--no-renames", "-z", target, commit]));
    const tracked = await names(dir, ["diff", "--name-only", "--no-renames", "-z", target]);
    const untracked = await names(dir, ["ls-files", "--others", "--exclude-standard", "-z"]);
    // An untracked file the merge doesn't have stays where it is.
    const changed = [...new Set([...tracked, ...untracked.filter((path) => moved.has(path))])];
    if (changed.some((path) => moved.has(path))) {
      const unclear: string[] = [];
      for (const path of changed)
        if (!moved.has(path) || !(await isAsIn(dir, commit, path))) unclear.push(path);
      if (unclear.length > 0)
        throw new Error(
          `An earlier merge into your branch was cut off, and ${unclear.join(", ")} in your working copy ${unclear.length === 1 ? "is" : "are"} neither as before it nor as after it. Commit what is yours of it, put the rest back with git restore, and merge again.`,
        );
      await git(dir, ["reset", "--quiet", "--hard", commit]);
    }
    await git(dir, ["update-ref", "-d", mark]);
  }
}

/** Whether the file in the working copy is as `commit` has it, or is in neither. */
async function isAsIn(dir: string, commit: string, path: string): Promise<boolean> {
  const there = await git(dir, ["rev-parse", "--verify", "--quiet", `${commit}:${path}`]).catch(() => "");
  const here = existsSync(join(dir, path)) ? await git(dir, ["hash-object", "--", path]).catch(() => "?") : "";
  return here === there;
}

async function names(dir: string, args: string[]): Promise<string[]> {
  return (await git(dir, args, { trim: false })).split("\0").filter(Boolean);
}

function isIn(dir: string, commit: string, ref: string): Promise<boolean> {
  return git(dir, ["merge-base", "--is-ancestor", commit, ref]).then(
    () => true,
    () => false,
  );
}
