// What this folder asks git and the disk. A look that fails throws `CouldNotLook`, so it never reads as
// "nothing found".

import { execFile } from "node:child_process";

export type NotLooked = {
  ok: false;
  /** `git`: git failed; `missing`: a folder that should be there is not; `unreadable`: a folder or a file cannot be read. */
  cause: "git" | "missing" | "unreadable";
  /** The folder or file, for the last two. */
  path?: string;
  reason: string;
};

export class CouldNotLook extends Error {
  readonly answer: NotLooked;
  constructor(cause: NotLooked["cause"], reason: string, path?: string) {
    super(reason);
    this.answer = { ok: false, cause, reason, ...(path === undefined ? {} : { path }) };
  }
}

/** The answer of `look`, or why it could not look. Any other error is a bug and is thrown on. */
export async function orWhyNot<T>(look: () => Promise<T>): Promise<T | NotLooked> {
  try {
    return await look();
  } catch (error) {
    if (error instanceof CouldNotLook) return error.answer;
    throw error;
  }
}

const GIT_MS = 60_000;

/** Paths as they are, and none of the project's hooks: one could change Crew's commit or refuse it. */
const SETTINGS = ["-c", "core.quotePath=false", "-c", "core.hooksPath=/dev/null"];

/** Runs git in a worktree and gives what it printed; `input` is its standard input. */
export function git(worktree: string, args: string[], { input = "", env = {} }: { input?: string; env?: NodeJS.ProcessEnv } = {}): Promise<Buffer> {
  return new Promise((done, failed) => {
    // No lock for a look: the crewmate's own git may be at work.
    const options = { timeout: GIT_MS, maxBuffer: Infinity, encoding: "buffer" as const, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", ...env } };
    const child = execFile("git", ["-C", worktree, ...SETTINGS, ...args], options, (error, stdout, stderr) => {
      if (error === null) return done(stdout);
      const why = error.killed === true ? `it took more than ${GIT_MS / 1000} seconds` : stderr.toString().trim().split("\n")[0] || `exit code ${error.code}`;
      failed(new CouldNotLook("git", `git ${args[0]} failed in ${worktree}: ${why}`));
    });
    // Git that ends before it read its input says why with its exit code.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

export const commitOf = async (worktree: string, name: string): Promise<string> => (await git(worktree, ["rev-parse", "--verify", `${name}^{commit}`])).toString().trim();

/** Two commits with one tree have the same files. */
export const treeOf = async (worktree: string, commit: string): Promise<string> => (await git(worktree, ["rev-parse", "--verify", `${commit}^{tree}`])).toString().trim();

/** Where the branch left its base: what the branch adds is counted from here. */
export const whereItLeft = async (worktree: string, base: string, head: string): Promise<string> => (await git(worktree, ["merge-base", base, head])).toString().trim();

/** The entries of a `-z` output. */
export const entries = (output: Buffer): string[] => output.toString("utf8").split("\0").slice(0, -1);

/** A version of a file as git keeps it. `hash` is git's own of the content, so one content has one hash. */
export type Blob = { path: string; hash: string; size: number };

/** The files of a commit, links and submodules left out: neither holds a file's content. */
export async function filesOf(worktree: string, commit: string): Promise<Blob[]> {
  return entries(await git(worktree, ["ls-tree", "-r", "-l", "-z", "--full-tree", commit])).flatMap((entry) => {
    const [, mode, hash, size, path] = /^(\d+) \w+ (\w+) +(\S+)\t([^]*)$/.exec(entry) ?? [];
    return hash !== undefined && path !== undefined && isFileMode(mode) ? [{ path, hash, size: Number(size) }] : [];
  });
}

export const isFileMode = (mode: string | undefined): boolean => mode?.startsWith("100") === true;

/** The contents of blobs, in the order asked. */
export async function contentsOf(worktree: string, hashes: string[]): Promise<Buffer[]> {
  if (hashes.length === 0) return [];
  const output = await git(worktree, ["cat-file", "--batch"], { input: hashes.map((hash) => `${hash}\n`).join("") });
  let at = 0;
  return hashes.map((hash) => {
    const end = output.indexOf(10, at);
    const [, type, size] = output.toString("utf8", at, end).split(" ");
    if (type !== "blob") throw new CouldNotLook("git", `git has no content for ${hash} in ${worktree}.`);
    const from = end + 1;
    at = from + Number(size) + 1;
    return output.subarray(from, at - 1);
  });
}
