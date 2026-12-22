// Which files of a branch are copies of private ones: the check before a branch lands on main, and before
// anything is pushed. A file counts when its content is that of a private file or nearly so; text pasted into
// another file is not seen. The caller names the private folders.

import { commitOf, contentsOf, CouldNotLook, entries, filesOf, git, isFileMode, type Blob, type NotLooked, orWhyNot, whereItLeft } from "./look.ts";
import { type ComparedFolder, contentOf, each, type Original, originalsOf } from "./originals.ts";
import { isBinary, type Pieces, piecesOf, similarity, tooFarApart } from "./similarity.ts";

/**
 * How alike a text must be to a private one to count: git's own default for a rename. On some 1,600 real private
 * texts of a kilobyte or more, 99% of the copies with three lines changed and 95% of those with a third of the
 * lines rewritten reach it, and of 2,000 public files beside them one does, which is related to its match.
 */
export const NEARLY_THE_SAME = 0.5;

/**
 * A smaller file is not looked at. It is a line or so, which two projects write alike with nothing copied (an
 * ignore file with a star, an empty export), and one changed word leaves such a text nothing to be known by.
 */
export const SMALLEST = 64;

/** One version of a file: a new content under the same path is another one. */
export type FileVersion = { path: string; hash: string };

export type PrivateCopy = FileVersion & {
  /** The private file, by its full path; the most alike when there are several. */
  original: string;
  /** Whether the content is the very same. */
  same: boolean;
  /** 0 to 1, by git's measure. */
  similarity: number;
};

export type BranchCopy = PrivateCopy & {
  /** Whether main lacks the file, or has it with a content the branch replaced. */
  change: "new" | "replaced";
  /** The file's mode in git: `100644`, or `100755` for one that can be run. */
  mode: string;
};

export type BranchLook = {
  worktree: string;
  /** What the branch is to land on, or what the remote has already: a branch, a remote's branch or a commit. */
  base: string;
  /** The version looked at; the worktree's own last commit unless given. */
  head?: string;
  folders: readonly ComparedFolder[];
  /** The files the Owner has put back. */
  putBack: readonly FileVersion[];
};

/** `head` is the commit looked at, `from` the one where the branch left its base. */
export type BranchLooked = { ok: true; head: string; from: string; copies: BranchCopy[] };
export type HistoryLooked = { ok: true; head: string; from: string; copies: PrivateCopy[] };

/**
 * The files a branch would land that are copies of private ones: new files, a renamed one under its new name,
 * and a file of main whose content the branch replaced with a private one's.
 */
export function copiesInBranch(look: BranchLook): Promise<BranchLooked | NotLooked> {
  return orWhyNot(async () => {
    const { worktree, folders, putBack } = look;
    const { head, from } = await ends(look);
    const changes = new Map<string, Pick<BranchCopy, "change" | "mode">>();
    const hashes = new Map<string, string>();
    // In turn: `:<mode before> <mode> <hash before> <hash> <what>`, the path. Renames are left as a new file and a removed one.
    const raw = entries(await git(worktree, ["diff-tree", "-r", "-z", "--raw", "--no-abbrev", "--no-renames", from, head]));
    for (let at = 0; at + 1 < raw.length; at += 2) {
      const [, mode, , hash, what] = (raw[at] ?? "").split(" ");
      const path = raw[at + 1] ?? "";
      if (mode === undefined || !isFileMode(mode) || hash === undefined) continue;
      changes.set(path, { change: what === "A" ? "new" : "replaced", mode });
      hashes.set(path, hash);
    }
    const back = new Set(putBack.map(({ path, hash }) => `${hash} ${path}`));
    const added = [...hashes].map(([path, hash]) => ({ path, hash })).filter(({ path, hash }) => !back.has(`${hash} ${path}`));
    const copies = await copiesAmong(worktree, from, added, folders);
    return { ok: true, head, from, copies: copies.map((copy) => ({ ...copy, change: "new", mode: "100644", ...changes.get(copy.path) })) };
  });
}

/**
 * The same of every file version in the branch's history, since a push sends each of its commits: also one a
 * later commit changed or removed. A content is named once, by one path it has. One the Owner put back is sent
 * by their word, whichever commit and path has it.
 */
export function copiesInHistory(look: BranchLook): Promise<HistoryLooked | NotLooked> {
  return orWhyNot(async () => {
    const { worktree, folders, putBack } = look;
    const { head, from } = await ends(look);
    const back = new Set(putBack.map(({ hash }) => hash));
    // Everything a push of the branch sends to a remote that has the base: commits, folders and files. A file's or a folder's line has its path.
    const objects = (await git(worktree, ["rev-list", "--objects", head, `^${look.base}`])).toString().split("\n");
    const added = objects.flatMap((line) => {
      const space = line.indexOf(" ");
      const hash = line.slice(0, space);
      return space === -1 || space === line.length - 1 || back.has(hash) ? [] : [{ hash, path: line.slice(space + 1) }];
    });
    return { ok: true, head, from, copies: await copiesAmong(worktree, from, added, folders) };
  });
}

async function ends({ worktree, base, head = "HEAD" }: BranchLook): Promise<{ head: string; from: string }> {
  const [commit, from] = await Promise.all([commitOf(worktree, head), whereItLeft(worktree, base, head)]);
  return { head: commit, from };
}

/** With their sizes, folders left out. */
async function sized(worktree: string, versions: readonly FileVersion[]): Promise<Blob[]> {
  if (versions.length === 0) return [];
  const answers = (await git(worktree, ["cat-file", "--batch-check=%(objecttype) %(objectsize)"], { input: versions.map(({ hash }) => `${hash}\n`).join("") })).toString().split("\n");
  return versions.flatMap((version, at) => {
    const [type, size] = (answers[at] ?? "").split(" ");
    if (type !== "blob" && type !== "tree") throw new CouldNotLook("git", `git has no content for ${version.path} in ${worktree}.`);
    return type === "blob" ? [{ ...version, size: Number(size) }] : [];
  });
}

type Candidate = Blob & { content: Buffer; pieces: Pieces | undefined };

const piecesUnlessBinary = (content: Buffer): Pieces | undefined => (isBinary(content) ? undefined : piecesOf(content));

async function copiesAmong(worktree: string, from: string, added: readonly FileVersion[], folders: readonly ComparedFolder[]): Promise<PrivateCopy[]> {
  const [originals, main, blobs] = await Promise.all([originalsOf(folders), filesOf(worktree, from), sized(worktree, added)]);
  // What main holds is out already, under whatever name.
  const out = new Set(main.map(({ hash }) => hash));
  // Two sizes too far apart rule a match out by the measure itself, so most files are never read.
  const mayMatch = originals.filter(({ size }) => size > 0);
  const looked = blobs.filter((blob) => blob.size >= SMALLEST && !out.has(blob.hash) && mayMatch.some(({ size }) => !tooFarApart(blob.size, size, NEARLY_THE_SAME)));
  const contents = await contentsOf(worktree, looked.map(({ hash }) => hash));
  const candidates = looked.map((blob, at): Candidate => {
    const content = contents[at] ?? Buffer.alloc(0);
    return { ...blob, content, pieces: piecesUnlessBinary(content) };
  });
  const best = await bestOriginals(candidates, mayMatch);
  const found = candidates.flatMap((candidate) => {
    const match = best.get(candidate);
    return match ? [{ candidate, match }] : [];
  });
  const copies: PrivateCopy[] = [];
  for (const { candidate, match } of found) {
    // An edit of a public file is as like main's version as it is like a private twin of that file: it brings nothing private.
    if (!match.same && (await mainHoldsOneAsLike(worktree, main, candidate, match.similarity))) continue;
    copies.push({ path: candidate.path, hash: candidate.hash, ...match });
  }
  return copies;
}

type Match = Pick<PrivateCopy, "original" | "same" | "similarity">;

async function bestOriginals(candidates: readonly Candidate[], originals: readonly Original[]): Promise<Map<Candidate, Match>> {
  const matches = new Map<Candidate, Match[]>();
  await each(originals, async (original) => {
    const near = candidates.filter(({ size, pieces }) => size === original.size || (pieces !== undefined && !tooFarApart(size, original.size, NEARLY_THE_SAME)));
    if (near.length === 0) return;
    const content = await contentOf(original);
    if (content === undefined) return;
    let read: Pieces | undefined;
    for (const candidate of near) {
      const same = content.equals(candidate.content);
      if (!same && candidate.pieces) read ??= piecesUnlessBinary(content);
      const alike = same ? 1 : candidate.pieces && read ? similarity(candidate.pieces, read) : 0;
      if (alike >= NEARLY_THE_SAME) matches.set(candidate, [...(matches.get(candidate) ?? []), { original: original.path, same, similarity: alike }]);
    }
  });
  const better = (a: Match, b: Match): number => Number(b.same) - Number(a.same) || b.similarity - a.similarity || (a.original < b.original ? -1 : 1);
  return new Map([...matches].flatMap(([candidate, all]) => {
    const [first] = all.sort(better);
    return first ? [[candidate, first] as const] : [];
  }));
}

async function mainHoldsOneAsLike(worktree: string, main: readonly Blob[], candidate: Candidate, least: number): Promise<boolean> {
  const { pieces, size } = candidate;
  if (!pieces) return false;
  const near = main.filter((blob) => !tooFarApart(size, blob.size, least));
  const contents = await contentsOf(worktree, near.map(({ hash }) => hash));
  return contents.some((content) => !isBinary(content) && similarity(pieces, piecesOf(content)) >= least);
}
