// Keeps copies of private files out of what the engine's crewmates deliver. The engine calls `clear` before it fixes a
// version of a branch: before a review, the story and the merge card. The copies found are taken out in a commit of
// Crew's own, so what is reviewed is what lands. What the Owner wants in it all the same goes back the same way, at the
// next such moment. `refusal` is the last look, at the landing itself.
//
// What is out of a branch, and what the Owner put back, is a file a branch in the engine's data. It is written before the
// branch changes, and Crew's commits come out the same when they are made again, so a stop at any moment is made good by
// the next call.

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { EngineBranch, EngineLanding, EngineWork } from "../../engine/contract.ts";
import { leftOutText } from "../../tasks/leftOutTexts.ts";
import type { LeftOut } from "../../tasks/record.ts";
import type { Git } from "../git.ts";
import { filesAt } from "../privateCopies/crewCommit.ts";
import { privateFoldersOf } from "../privateCopies/folders.ts";
import { commitOf, CouldNotLook, git as ask } from "../privateCopies/look.ts";
import { copiesInBranch, copiesInHistory } from "../privateCopies/privateCopies.ts";
import { putBack as putFilesBack } from "../privateCopies/takeOut.ts";
import { pathsIn, takeCopiesOut } from "../privateFiles.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

/** What stands on a branch is not looked at again within this time while its commit is the same. */
const LOOKED_MS = 15_000;

type State = {
  task: string;
  repo: string;
  branch: string;
  leftOut?: LeftOut[];
  /** What the Owner lets land. `owed`: it is not on the branch again yet. */
  putBack?: (Pick<LeftOut, "path" | "hash" | "mode" | "original"> & { owed: boolean })[];
};

export type EngineClearingOptions = {
  /** The engine's own folder of these files. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Pick<Git, "main">;
};

export type Clearing = {
  clear: (work: EngineBranch) => Promise<string | undefined>;
  /** Why a version may not land: it has copies of private files the Owner did not put back. */
  refusal: (work: Pick<EngineWork, "repoDir" | "branch" | "head">) => Promise<string | undefined>;
  leftOut: (task: string) => LeftOut[];
  /** Has these files on the branch again from its next version on. Gives those it knows. */
  putBack: (task: string, files: readonly { path: string; hash: string }[]) => LeftOut[];
};

/** Lands only what has no copies of private files, and nothing in a project that is `closed`. */
export const clearedLanding = (landing: EngineLanding, { refusal }: Pick<Clearing, "refusal">, closed: (repo: string) => string | undefined = () => undefined): EngineLanding => ({
  ...landing,
  async land(work) {
    const why = closed(work.repoDir) ?? (await refusal(work));
    if (why !== undefined) throw new Error(why);
    return landing.land(work);
  },
});

export function engineClearing({ state, workspace, git }: EngineClearingOptions): Clearing {
  const paths = pathsIn(workspace);
  const fileOf = (repo: string, branch: string): string => join(state, `${createHash("sha256").update(`${repo}\0${branch}`).digest("hex").slice(0, 24)}.json`);
  const readFile = (file: string): State | undefined => {
    const text = whenThere(() => readFileSync(file, "utf8"));
    return text === undefined ? undefined : (JSON.parse(text) as State);
  };
  const put = (kept: State): void => {
    mkdirSync(state, { recursive: true });
    writeWhole(fileOf(kept.repo, kept.branch), `${JSON.stringify(kept)}\n`);
  };
  const statesOf = (task: string): State[] =>
    (whenThere(() => readdirSync(state)) ?? [])
      .filter((name) => name.endsWith(".json"))
      .flatMap((name) => readFile(join(state, name)) ?? [])
      .filter((each) => each.task === task);

  const foldersOf = (repo: string, task: string) => privateFoldersOf(workspace, { id: task, repoDir: relative(workspace, repo) });
  const line = async (worktree: string, ...args: string[]): Promise<string> => (await ask(worktree, args)).toString().trim();
  const maybe = (worktree: string, ref: string): Promise<string | undefined> => commitOf(worktree, ref).catch(() => undefined);
  const isIn = (worktree: string, commit: string, tip: string): Promise<boolean> => line(worktree, "merge-base", "--is-ancestor", commit, tip).then(() => true, () => false);

  /**
   * A push sends every commit of a branch, so a copy that a later commit took out would go with the earlier one. Then the
   * commits that were not sent yet become one, with the same files: neither the worktree nor what is reviewed changes.
   */
  const foldHistory = async ({ worktreeDir: worktree, branch, repoDir, taskId }: EngineBranch, head: string, putBack: State["putBack"] = []): Promise<void> => {
    if ((await line(worktree, "rev-parse", "--symbolic-full-name", "HEAD")) !== `refs/heads/${branch}`) return;
    const remote = await line(worktree, "config", "--get", `branch.${branch}.remote`).catch(() => "origin");
    const main = await git.main(repoDir);
    const mainName = main.replace("refs/heads/", "");
    // The engine gives a task a remote of its own, which may not have been fetched yet.
    let onRemote = await commitOf(worktree, main);
    for (const each of [`${remote}/HEAD`, `${remote}/${mainName}`, "origin/HEAD", `origin/${mainName}`]) {
      const there = await maybe(worktree, `refs/remotes/${each}`);
      if (there === undefined) continue;
      onRemote = there;
      break;
    }
    const sent = await maybe(worktree, `refs/remotes/${remote}/${branch}`);
    const base = sent !== undefined && (await isIn(worktree, sent, head)) ? sent : onRemote;
    const looked = await copiesInHistory({ worktree, base, head, folders: foldersOf(repoDir, taskId), putBack });
    if (!looked.ok) throw new Error(looked.reason);
    if (looked.copies.length === 0) return;
    const stand = await line(worktree, "merge-base", onRemote, head);
    const parents = base === sent ? [sent, ...((await isIn(worktree, stand, sent)) ? [] : [stand])] : [stand];
    const subjects = (await line(worktree, "log", "--reverse", "--no-merges", "--format=%s", head, ...parents.map((each) => `^${each}`))).split("\n");
    const [first = branch, ...others] = subjects;
    const date = await line(worktree, "show", "-s", "--format=%ct +0000", head);
    const message = [first, ...(others.length > 0 ? [others.map((each) => `- ${each}`).join("\n")] : [])].join("\n\n");
    const made = (await ask(worktree, ["commit-tree", `${head}^{tree}`, ...parents.flatMap((each) => ["-p", each]), "--no-gpg-sign"], { input: `${message}\n`, env: { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } })).toString().trim();
    // Only while the branch is where it was looked at: git checks it itself.
    await line(worktree, "update-ref", "-m", "crew: one commit without private files", `refs/heads/${branch}`, made, head);
  };

  const looked = new Map<string, { head: string; at: number; words: string | undefined }>();

  const clear = async (work: EngineBranch): Promise<string | undefined> => {
    const { taskId, repoDir: repo, worktreeDir: worktree, branch } = work;
    const read = (): State => readFile(fileOf(repo, branch)) ?? { task: taskId, repo, branch };
    let known = read();
    let head = await commitOf(worktree, "HEAD");
    const owed = (known.putBack ?? []).filter((each) => each.owed);
    const before = looked.get(fileOf(repo, branch));
    if (owed.length === 0 && before?.head === head && Date.now() - before.at < LOOKED_MS) return before.words;
    if (owed.length > 0) {
      const there = await filesAt(worktree, head);
      const missing = owed.filter(({ path, hash }) => there.get(path)?.hash !== hash);
      if (missing.length > 0) {
        const made = await putFilesBack(worktree, head, missing);
        if (!made.ok) throw new Error(`Crew could not put back the files the captain wants in your branch. ${made.reason} Commit your work and try again.`);
        head = made.head;
      }
      known = { ...known, putBack: (known.putBack ?? []).map((each) => ({ ...each, owed: false })) };
      put(known);
    }
    const taken = await takeCopiesOut({
      workspace,
      worktree,
      base: await git.main(repo),
      head,
      folders: foldersOf(repo, taskId),
      known,
      keep(leftOut) {
        known = { ...read(), leftOut };
        put(known);
      },
    });
    if (!taken.ok) throw new Error(taken.why === "look" ? `Crew could not check the branch for copies of private files, and goes on with none it has not checked. ${taken.reason}` : `The branch has copies of private files, and Crew could not take them out. ${taken.reason} Commit your work and try again.`);
    if (work.published) await foldHistory(work, taken.head, known.putBack);
    const words = [
      ...(owed.length > 0 ? [`Put back on the captain's word: ${owed.map(({ path }) => path).join(", ")}.`] : []),
      ...(taken.leftOut.length > 0 ? [leftOutText(paths.inFull(taken.leftOut))] : []),
    ].join("\n");
    const said = words === "" ? undefined : words;
    looked.set(fileOf(repo, branch), { head: await commitOf(worktree, "HEAD"), at: Date.now(), words: said });
    return said;
  };

  // One at a time: a look reads every private file, and two on one branch would meet in its commits.
  let turn: Promise<unknown> = Promise.resolve();
  const next = <T>(what: () => Promise<T>): Promise<T> => {
    const done = turn.then(what).catch((error: unknown) => {
      throw error instanceof CouldNotLook ? new Error(error.answer.reason) : error;
    });
    turn = done.catch(() => undefined);
    return done;
  };

  return {
    clear: (work) => next(() => clear(work)),
    refusal: ({ repoDir: repo, branch, head }) =>
      next(async () => {
        const known = readFile(fileOf(repo, branch));
        const found = await copiesInBranch({ worktree: repo, base: await git.main(repo), head, folders: foldersOf(repo, known?.task ?? ""), putBack: known?.putBack ?? [] });
        if (!found.ok) return `Crew could not check the work for copies of private files, and lands none it has not checked. ${found.reason}`;
        return found.copies.length === 0 ? undefined : `The work has copies of private files, which do not land: ${found.copies.map(({ path }) => path).join(", ")}. Have the crewmate show its merge card again.`;
      }),
    leftOut: (task) => statesOf(task).flatMap(({ leftOut = [] }) => leftOut),
    putBack(task, files) {
      const back: LeftOut[] = [];
      for (const known of statesOf(task)) {
        const chosen = (known.leftOut ?? []).filter(({ path, hash }) => files.some((each) => each.path === path && each.hash === hash));
        if (chosen.length === 0) continue;
        back.push(...chosen);
        const isChosen = ({ path, hash }: { path: string; hash: string }): boolean => chosen.some((each) => each.path === path && each.hash === hash);
        put({
          ...known,
          leftOut: (known.leftOut ?? []).filter((each) => !isChosen(each)),
          putBack: [...(known.putBack ?? []).filter((each) => !isChosen(each)), ...chosen.map(({ path, hash, mode, original }) => ({ path, hash, mode, original, owed: true }))],
        });
      }
      return back;
    },
  };
}
