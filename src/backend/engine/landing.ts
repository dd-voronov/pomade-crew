// How the engine's approved work gets on main: as one commit, made by `pomade-git`, once, whatever is cut off.
//
// A squashed branch is not in main's history, so each landing leaves a ref, `refs/pomade-crew/landed/<the commit on
// main>/<the version>`, which points at the version. It outlives the branch and Crew's own files, and it is what "is
// it in main" is answered from. It counts while its commit is on main.
//
// Before `pomade-git` starts, a note says what is to land and where main was. Whoever finds a note, at the next try or
// at the next start, looks at what became of it (`settle`):
//
//   the commit is on main     → it landed: the ref is made
//   combined, not committed   → `pomade-git` was ended in the middle: main's files are put back
//   neither                   → it did not land
//
// The commit is known by its content, not by a mark: its files are what main's one before and the version give together.
// So one that somebody squashed by hand counts too, and none is made twice.

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type { EngineLanded, EngineLanding, EngineWork } from "../../engine/contract.ts";
import { type Git, gitOf, type NotDone, type Ran, run } from "../git.ts";
import { messageOf } from "../mergeCards.ts";
import { writeWhole } from "../taskFiles.ts";

const REFS = "refs/pomade-crew/landed";
const GIT_MS = 60_000;
/** How long a landing waits for another Git operation in the project. */
const BUSY_MS = 120_000;
const LOOK_MS = 500;

/** What is to land; `from` is the commit main was at. */
type Note = { repo: string; branch: string; head: string; from: string };
type Landed = { sha: string; from: string };
/** What became of a note: landed as this commit; not at all, and main's files are as they were; or nobody can tell. */
type Settled = { landed?: Landed; unclear?: string };

export type EngineLandingOptions = {
  /** The engine's own folder of notes. */
  state: string;
  say: (words: string) => void;
  git?: Pick<Git, "main" | "merge" | "messages">;
  env?: NodeJS.ProcessEnv;
  busyMs?: number;
};

export function engineLanding({ state, say, env = process.env, git = gitOf(env), busyMs = BUSY_MS }: EngineLandingOptions): EngineLanding {
  const ask = (repo: string, ...args: string[]): Promise<Ran> => run("git", ["-C", repo, ...args], { timeout: GIT_MS, env });
  const read = async (repo: string, ...args: string[]): Promise<string> => {
    const { code, stdout, stderr } = await ask(repo, ...args);
    if (code !== 0) throw new Error(`git ${args[0] ?? ""} failed in ${repo}: ${stderr.trim()}`);
    return stdout.trim();
  };
  const lines = (text: string): string[] => text.split("\n").filter((line) => line !== "");
  const isIn = async (repo: string, commit: string, ref: string): Promise<boolean> => (await ask(repo, "merge-base", "--is-ancestor", commit, ref)).code === 0;

  const fileOf = ({ repo, branch }: Pick<Note, "repo" | "branch">): string => join(state, `${createHash("sha256").update(`${repo}\0${branch}`).digest("hex").slice(0, 24)}.json`);
  const forget = (note: Note): void => rmSync(fileOf(note), { force: true });

  /** The files `into` and `head` give together: a tree, or the files both changed. */
  const together = async (repo: string, into: string, head: string): Promise<{ tree: string } | { conflicts: string[] }> => {
    const { code, stdout, stderr } = await ask(repo, "merge-tree", "--write-tree", "--name-only", "--no-messages", into, head);
    const [tree = "", ...files] = lines(stdout);
    if (code === 0) return { tree };
    if (code === 1) return { conflicts: [...new Set(files)] };
    throw new Error(`git could not combine ${head.slice(0, 7)} with main in ${repo}: ${stderr.trim()}`);
  };

  /** What `pomade-git` wrote down of squashes, its panel's too; its file goes by branch and forgets one that is gone. */
  const squashes = async (repo: string): Promise<{ head: string; sha: string }[]> => {
    const common = await read(repo, "rev-parse", "--path-format=absolute", "--git-common-dir");
    try {
      const kept = JSON.parse(readFileSync(join(common, "pomade-landings.json"), "utf8")) as { tip?: unknown; commit?: unknown }[];
      return kept.flatMap(({ tip, commit }) => (typeof tip === "string" && typeof commit === "string" ? [{ head: tip, sha: commit }] : []));
    } catch {
      return [];
    }
  };

  const landed = async (repo: string): Promise<EngineLanded[]> => {
    const main = await git.main(repo);
    const refs = lines(await read(repo, "for-each-ref", "--format=%(refname)", REFS)).flatMap((ref) => {
      const [sha, head] = ref.slice(REFS.length + 1).split("/");
      return sha && head ? [{ head, sha }] : [];
    });
    const known = new Set(refs.map(({ head, sha }) => `${sha}/${head}`));
    const all = [...refs, ...(await squashes(repo)).filter(({ head, sha }) => !known.has(`${sha}/${head}`))];
    if (all.length === 0) return [];
    // One look for all of them: what the repository still has, and what of it main does not.
    const named = [...new Set(all.flatMap(({ head, sha }) => [head, sha]))];
    const there = new Set(lines(await read(repo, "rev-list", "--no-walk=unsorted", "--ignore-missing", ...named)));
    const shas = [...new Set(all.map(({ sha }) => sha))].filter((sha) => there.has(sha));
    if (shas.length === 0) return [];
    const elsewhere = new Set(lines(await read(repo, "rev-list", ...shas, "--not", main)));
    const counted = all.filter(({ head, sha }) => there.has(head) && there.has(sha) && !elsewhere.has(sha));
    if (counted.length === 0) return [];
    const parents = new Map(
      lines(await read(repo, "rev-list", "--no-walk=unsorted", "--parents", ...new Set(counted.map(({ sha }) => sha)))).map((line) => {
        const [sha = "", from = sha] = line.split(" ");
        return [sha, from];
      }),
    );
    return counted.map(({ head, sha }) => ({ head, sha, from: parents.get(sha) ?? sha }));
  };

  /** Whether another operation of Pomade's holds the repository: its lock names a process that runs. */
  const isHeld = async (repo: string): Promise<boolean> => {
    const own = await read(repo, "rev-parse", "--absolute-git-dir");
    try {
      const { pid } = JSON.parse(readFileSync(join(own, "pomade-operation.lock"), "utf8")) as { pid?: unknown };
      if (typeof pid !== "number") return false;
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  };
  const free = async (repo: string): Promise<boolean> => {
    for (const end = Date.now() + busyMs; await isHeld(repo); await sleep(LOOK_MS)) if (Date.now() >= end) return false;
    return true;
  };

  const record = (repo: string, { sha }: Landed, head: string): Promise<string> => read(repo, "update-ref", "-m", "crew: landed", `${REFS}/${sha}/${head}`, head);

  /** The commit on main since `from` that holds what the version adds to the one before it. */
  const foundOnMain = async ({ repo, head, from }: Note, main: string): Promise<Landed | undefined> => {
    if (!(await isIn(repo, from, main))) return undefined;
    for (const line of lines(await read(repo, "log", "--first-parent", "--reverse", "--format=%H %T %P", `${from}..${main}`))) {
      const [sha = "", tree, before, second] = line.split(" ");
      if (!before || second) continue;
      const made = await together(repo, before, head);
      if ("tree" in made && made.tree === tree) return { sha, from: before };
    }
    return undefined;
  };

  /**
   * Puts main's files back when they are what `pomade-git` leaves between combining and committing: all of it staged,
   * nothing else changed. Then nothing of anybody's is lost.
   */
  const putBack = async ({ repo, head }: Note, main: string): Promise<string | undefined> => {
    if ((await read(repo, "status", "--porcelain")) === "") return undefined;
    const merging = await ask(repo, "rev-parse", "--verify", "--quiet", "MERGE_HEAD");
    const staged = await ask(repo, "write-tree");
    const made = await together(repo, main, head);
    const own =
      (await ask(repo, "symbolic-ref", "--quiet", "HEAD")).stdout.trim() === main &&
      (merging.code !== 0 || merging.stdout.trim() === head) &&
      staged.code === 0 &&
      "tree" in made &&
      made.tree === staged.stdout.trim() &&
      (await ask(repo, "diff", "--quiet")).code === 0 &&
      (await read(repo, "ls-files", "--others", "--exclude-standard")) === "";
    if (!own) {
      // Changes of somebody's own: this landing left nothing behind, or nobody can tell it apart.
      return merging.code === 0 && merging.stdout.trim() === head ? `A merge of this work was cut off in ${repo}, and its files were changed since. Finish or abort it there first (git merge --abort).` : undefined;
    }
    await read(repo, "reset", "--quiet", "--merge", "HEAD");
    say(`a landing that was cut off is taken back in ${repo}`);
    return undefined;
  };

  /** Looks at what became of a note, and ends it. */
  const settle = async (note: Note): Promise<Settled> => {
    const { repo, head } = note;
    if (!(await free(repo))) return { unclear: "Another Git operation is running in the project." };
    const main = await git.main(repo);
    const known = (await landed(repo)).find((each) => each.head === head);
    const found = known ? { sha: known.sha, from: known.from } : await foundOnMain(note, main);
    if (found) {
      await record(repo, found, head);
      forget(note);
      return { landed: found };
    }
    const unclear = await putBack(note, main);
    if (unclear !== undefined) return { unclear };
    forget(note);
    return {};
  };

  const noted = (): Note[] => {
    try {
      return readdirSync(state)
        .filter((name) => name.endsWith(".json"))
        .map((name) => JSON.parse(readFileSync(join(state, name), "utf8")) as Note);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") say(`the notes of landings cannot be read: ${String(error)}`);
      return [];
    }
  };

  /** The engine knows a conflict, and changes that are not committed, by these words, and tells the Owner in plain ones. */
  const conflictOf = (branch: string, into: string, files: readonly string[]): string => `Merging ${branch} into ${into} hit a conflict; resolve it manually. Both changed the same lines of ${files.join(", ")}.`;

  const reasonOf = ({ why, reason, files }: NotDone, branch: string, into: string): string => {
    if (why === "agents") return "An agent is at work in a folder Git would change. Merge again when it is done.";
    if (why === "busy") return "Another Git operation is running in the project.";
    return why === "conflict" ? conflictOf(branch, into, files) : reason;
  };

  const land = async ({ repoDir: repo, branch, into, head, title, message }: EngineWork): Promise<Landed> => {
    const main = await git.main(repo);
    if (main !== `refs/heads/${into}`) throw new Error(`Crew lands work on ${main.replace("refs/heads/", "")} alone, not on ${into}.`);
    // What an earlier try left, of this branch or another one of the project.
    for (const each of noted().filter((note) => note.repo === repo)) {
      const before = await settle(each);
      if (before.unclear !== undefined) throw new Error(before.unclear);
    }
    const known = (await landed(repo)).find((each) => each.head === head);
    if (known) {
      const there = { sha: known.sha, from: known.from };
      await record(repo, there, head);
      return there;
    }
    if ((await read(repo, "rev-parse", `refs/heads/${branch}^{commit}`)) !== head) throw new Error(`The branch ${branch} is no longer at ${head.slice(0, 7)}.`);
    const from = await read(repo, "rev-parse", main);
    const made = await together(repo, from, head);
    if ("conflicts" in made) throw new Error(conflictOf(branch, into, made.conflicts));
    if (made.tree === (await read(repo, "rev-parse", `${from}^{tree}`))) {
      // Nothing in it that main lacks: squashed there by hand, or changed back.
      const there = { sha: from, from };
      await record(repo, there, head);
      return there;
    }
    // Pomade refuses it too. Here it makes sure that whatever a note finds in main's files later came from the landing.
    if ((await read(repo, "status", "--porcelain")) !== "") throw new Error(`The repository has uncommitted changes on ${into} in ${repo}. Commit or discard them first.`);
    const { subject, body } = message === undefined ? messageOf(title ?? branch, await git.messages(repo, branch)) : { subject: message, body: "" };
    const words = [subject, body].filter((part) => part !== "").join("\n\n");
    const note: Note = { repo, branch, head, from };
    mkdirSync(state, { recursive: true });
    writeWhole(fileOf(note), `${JSON.stringify(note)}\n`);
    let merged = await git.merge(repo, branch, words);
    for (const end = Date.now() + busyMs; !merged.ok && merged.why === "busy" && Date.now() < end; merged = await git.merge(repo, branch, words)) await sleep(LOOK_MS);
    // Its answer may be missing though it landed, so what counts is what is there.
    const after = await settle(note);
    if (after.landed) return after.landed;
    throw new Error(after.unclear ?? (merged.ok ? "pomade-git said that it landed, and it is not on main." : reasonOf(merged, branch, into)));
  };

  /** What the last run left is looked at first: before that nobody can say what is on main. */
  const looked = (async (): Promise<void> => {
    for (const note of noted())
      try {
        const { landed: done, unclear } = await settle(note);
        say(`${note.branch}: a landing was cut off; ${done ? `it is on main as ${done.sha.slice(0, 7)}` : (unclear ?? "it did not land")}`);
      } catch (error) {
        say(`${note.branch}: a landing was cut off, and nobody can tell what became of it: ${String(error)}`);
      }
  })();
  // One at a time over all projects: a landing takes about a second, and two in one repository would wait anyway.
  let work: Promise<unknown> = looked;
  const next = <T>(what: () => Promise<T>): Promise<T> => {
    const done = work.then(what);
    work = done.catch(() => undefined);
    return done;
  };

  return {
    land: (asked) => next(() => land(asked)),
    landed: (repo) => looked.then(() => landed(repo)).catch((): EngineLanded[] => []),
  };
}
