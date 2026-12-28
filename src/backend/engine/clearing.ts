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
import type { LeftOutFile } from "../../engine/workApi.ts";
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
  /** `owed`: the Owner took their word for it back, and it is on the branch still. */
  leftOut?: (LeftOut & { owed?: true })[];
  /** What the Owner lets land. `owed`: it is not on the branch again yet. `lands`: the branch brings it to main, as of the last look. */
  putBack?: (LeftOut & { owed: boolean; lands: boolean })[];
  /** The team lead's branch it goes into. */
  into?: string;
  /** For a team lead's branch: what the Owner let land with its crew's work, taken over once, so that their later word on this branch holds. */
  ofCrew?: FileVersion[];
};
type FileVersion = { path: string; hash: string };

const isSame = (one: FileVersion, other: FileVersion): boolean => one.path === other.path && one.hash === other.hash;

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
  /** What is out of a task's branch, and what the Owner has in it all the same. */
  leftOut: (task: string) => LeftOutFile[];
  /** Has these files on the branch again from its next version on. Gives those it knows. */
  putBack: (task: string, files: readonly FileVersion[]) => FileVersion[];
  /** Takes that back: from its next version on the branch is without them. */
  leaveOut: (task: string, files: readonly FileVersion[]) => FileVersion[];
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

/** A file the crewmate made only to hand something to the app must not be committed for this. */
const TRY_AGAIN = "Commit what belongs to the change, move every other file out of the worktree, and try again.";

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
  const states = (): State[] =>
    (whenThere(() => readdirSync(state)) ?? []).filter((name) => name.endsWith(".json")).flatMap((name) => readFile(join(state, name)) ?? []);
  const statesOf = (task: string): State[] => states().filter((each) => each.task === task);

  const foldersOf = (repo: string, task: string) => privateFoldersOf(workspace, { id: task, repoDir: relative(workspace, repo) });
  const line = async (worktree: string, ...args: string[]): Promise<string> => (await ask(worktree, args)).toString().trim();
  const maybe = (worktree: string, ref: string): Promise<string | undefined> => commitOf(worktree, ref).catch(() => undefined);
  const isIn = (worktree: string, commit: string, tip: string): Promise<boolean> => line(worktree, "merge-base", "--is-ancestor", commit, tip).then(() => true, () => false);

  /** The branch this one's work goes into, which it is compared with: a team lead's for its crew, else main. */
  const goalOf = async ({ repoDir, into }: Pick<EngineBranch, "repoDir" | "into">): Promise<string> => (into === undefined ? await git.main(repoDir) : `refs/heads/${into}`);

  /**
   * A push sends every commit of a branch, and so does a merge into a team lead's, which is pushed later. So a copy that a
   * later commit took out would go with the earlier one. Then the commits that were not sent yet become one, with the same files: neither the worktree nor what is reviewed changes.
   */
  const foldHistory = async ({ worktreeDir: worktree, branch, repoDir, taskId, into, hasCrew }: EngineBranch, head: string, putBack: State["putBack"] = []): Promise<void> => {
    if ((await line(worktree, "rev-parse", "--symbolic-full-name", "HEAD")) !== `refs/heads/${branch}`) return;
    const remote = await line(worktree, "config", "--get", `branch.${branch}.remote`).catch(() => "origin");
    const main = await goalOf({ repoDir, ...(into === undefined ? {} : { into }) });
    const mainName = main.replace("refs/heads/", "");
    // The engine gives a task a remote of its own, which may not have been fetched yet.
    let onRemote = await commitOf(worktree, main);
    // A team lead's branch is newest here, whatever of it was sent.
    for (const each of into === undefined ? [`${remote}/HEAD`, `${remote}/${mainName}`, "origin/HEAD", `origin/${mainName}`] : []) {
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
    if (hasCrew) throw new Error("Earlier commits of your branch have copies of private files, and have to become one commit without them, which your crew's branches stand on. Merge or close your crew's open work first, and try again.");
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

  /** What the Owner put back on a crewmate's branch may land with the lead's too, which that work goes into. */
  const withCrews = (known: State): State => {
    const { ofCrew = [], leftOut = [], putBack = [] } = known;
    const isNew = (file: FileVersion): boolean => ![...ofCrew, ...putBack].some((each) => isSame(each, file));
    const theirs = states()
      .filter(({ repo, into }) => repo === known.repo && into === known.branch)
      .flatMap((state) => state.putBack ?? [])
      .filter((file, at, all) => !file.owed && file.lands && isNew(file) && all.findIndex((each) => isSame(each, file)) === at);
    if (theirs.length === 0) return known;
    return {
      ...known,
      leftOut: leftOut.filter((each) => !theirs.some((other) => isSame(other, each))),
      putBack: [...putBack, ...theirs],
      ofCrew: [...ofCrew, ...theirs.map(({ path, hash }) => ({ path, hash }))],
    };
  };

  const looked = new Map<string, { head: string; at: number; words: string | undefined }>();

  const clear = async (work: EngineBranch): Promise<string | undefined> => {
    const { taskId, repoDir: repo, worktreeDir: worktree, branch } = work;
    const { into } = work;
    const read = (): State => ({ ...(readFile(fileOf(repo, branch)) ?? { task: taskId, repo, branch }), ...(into === undefined ? {} : { into }) });
    let known = withCrews(read());
    if (known.ofCrew !== undefined) put(known);
    let head = await commitOf(worktree, "HEAD");
    const owed = (known.putBack ?? []).filter((each) => each.owed);
    const before = looked.get(fileOf(repo, branch));
    const isLeaving = known.leftOut?.some((each) => each.owed) ?? false;
    if (owed.length === 0 && !isLeaving && before?.head === head && Date.now() - before.at < LOOKED_MS) return before.words;
    if (owed.length > 0) {
      const there = await filesAt(worktree, head);
      const missing = owed.filter(({ path, hash }) => there.get(path)?.hash !== hash);
      if (missing.length > 0) {
        const made = await putFilesBack(worktree, head, missing);
        if (!made.ok) throw new Error(`Crew could not put back the files the captain wants in your branch. ${made.reason} ${TRY_AGAIN}`);
        head = made.head;
      }
      // Read anew at each write: the Owner may have chosen meanwhile.
      const now = read();
      known = { ...now, putBack: (now.putBack ?? []).map((each) => (owed.some((other) => isSame(other, each)) ? { ...each, owed: false, lands: true } : each)) };
      put(known);
    }
    const taken = await takeCopiesOut({
      workspace,
      worktree,
      base: await goalOf(work),
      head,
      folders: foldersOf(repo, taskId),
      known,
      keep(leftOut) {
        const now = read();
        const chosen = (now.leftOut ?? []).filter((each) => each.owed && !leftOut.some((other) => isSame(other, each)));
        known = { ...now, leftOut: [...leftOut.filter((each) => !now.putBack?.some((other) => isSame(other, each))), ...chosen] };
        put(known);
      },
    });
    if (!taken.ok) throw new Error(taken.why === "look" ? `Crew could not check the branch for copies of private files, and goes on with none it has not checked. ${taken.reason}` : `The branch has copies of private files, and Crew could not take them out. ${taken.reason} ${TRY_AGAIN}`);
    if (work.published || work.into !== undefined) await foldHistory(work, taken.head, known.putBack);
    if (isLeaving || (known.putBack ?? []).length > 0) {
      const [main, there] = [await filesAt(worktree, taken.from), await filesAt(worktree, taken.head)];
      const has = ({ path, hash }: FileVersion): boolean => there.get(path)?.hash === hash;
      const now = read();
      put({
        ...now,
        leftOut: (now.leftOut ?? []).map(({ owed: isOwed, ...each }) => ({ ...each, ...(isOwed && has(each) ? { owed: true } : {}) })),
        putBack: (now.putBack ?? []).map((each) => ({ ...each, lands: has(each) && main.get(each.path)?.hash !== each.hash })),
      });
    }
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
    leftOut: (task) =>
      statesOf(task).flatMap(({ leftOut = [], putBack = [] }) => [
        ...leftOut.map(({ path, hash, original, same, owed }) => ({ path, hash, original, same, back: false, waits: owed === true })),
        ...putBack.filter(({ owed, lands }) => owed || lands).map(({ path, hash, original, same, owed }) => ({ path, hash, original, same, back: true, waits: owed })),
      ]),
    putBack: (task, files) =>
      statesOf(task).flatMap((known) => {
        const { leftOut = [], putBack = [] } = known;
        const isChosen = (each: FileVersion): boolean => files.some((file) => isSame(file, each));
        const chosen = leftOut.filter(isChosen);
        // One that is on the branch still has nowhere to come back from.
        const back = chosen.map(({ owed, ...file }) => ({ ...file, owed: owed !== true, lands: owed === true }));
        if (chosen.length > 0) put({ ...known, leftOut: leftOut.filter((each) => !isChosen(each)), putBack: [...putBack.filter((each) => !back.some((other) => isSame(other, each))), ...back] });
        return chosen;
      }),
    leaveOut: (task, files) =>
      statesOf(task).flatMap((known) => {
        const { leftOut = [], putBack = [] } = known;
        const chosen = putBack.filter((each) => files.some((file) => isSame(file, each)));
        const out = chosen.map(({ owed, lands: _lands, ...file }) => ({ ...file, ...(owed ? {} : { owed: true as const }) }));
        if (chosen.length > 0) put({ ...known, leftOut: [...leftOut.filter((each) => !out.some((other) => isSame(other, each))), ...out], putBack: putBack.filter((each) => !chosen.includes(each)) });
        return chosen;
      }),
  };
}
