// The files a card's prose names. They are looked for once, when the card is made or a line is written under it, and
// kept beside the card as places: the project that owns the file, and the path in it. So a link works after the
// project moved, and after the worktree the file was written in is gone.

import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import { foldName, isInside, isPomadeFolderPath, joinPath, nameWordMatcher, type NameMatch, parseNameWord, type WordMatches } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { CardFileLink, FileAnswer } from "../cards/api.ts";
import { type CardProse, namesInProse, wordsInProse, writtenPaths } from "../cards/fileNames.ts";
import { groupList } from "../groups/tree.ts";
import type { TaskRecord } from "../tasks/record.ts";
import type { FilePlace, FoundName } from "./cardFiles.ts";
import type { Git } from "./git.ts";

/** The most files one name may mean: they are chosen from in a small menu. */
const PLACES_MAX = 10;
/** The most names looked for on one card, which is also what Pomade takes in a call. */
const WORDS_MAX = 200;
/** How long a card waits for the search; it goes up without links then. */
const SEARCH_MS = 3000;

/** Where a crewmate's own copy of its project is. */
type OwnCopy = Pick<TaskRecord, "projectId" | "worktreeDir">;
type Project = { id: string; root: string };

export type SearchFrom = {
  /** The project to look from, or the group: its projects together are the nearest level then. */
  projectId: string;
  /** The task whose crewmate writes: its worktree is looked in first. */
  task?: OwnCopy | undefined;
  /** The folder the agent made the call in. */
  cwd?: string | undefined;
};

/** What came of a search. A name with no files here has too many; one that is not here has none. */
export type FoundNames = {
  places: ReadonlyMap<string, FilePlace[]>;
  /** The paths the agent wrote that nothing is at, by which it is told. */
  notThere: string[];
};

export type FileLinks = {
  /** Undefined when it could not be found out: Pomade is away, does not know the call, or takes too long. */
  find(prose: CardProse, from: SearchFrom): Promise<FoundNames | undefined>;
  /** The links as a screen shows them. */
  shown(links: readonly FoundName[]): Promise<CardFileLink[]>;
  /** Where a place is now: in the crewmate's worktree while the file is there, else in its project. */
  fileAt(place: FilePlace, task: OwnCopy | undefined): Promise<FileAnswer>;
};

export type FileLinksOptions = {
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Pick<Git, "files">;
  host: () => Pick<HostClient, "files" | "project"> | undefined;
  say: (words: string) => void;
  searchMs?: number;
};

/** The links of a card that says `words` now: what was found for each, else what was kept of it. */
export function linksOf(words: readonly string[], found: FoundNames | undefined, kept: readonly FoundName[]): FoundName[] {
  const before = new Map(kept.map(({ name, places }) => [name, places]));
  return words.flatMap((name) => {
    const places = found?.places.get(name) ?? before.get(name) ?? [];
    return places.length > 0 ? [{ name, places }] : [];
  });
}

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

export function fileLinks({ workspace, git, host, say, searchMs = SEARCH_MS }: FileLinksOptions): FileLinks {
  /** A path of the disk as one of the workspace; undefined for one outside it. */
  const inWorkspace = (path: string): string | undefined => {
    const inside = relative(workspace, path);
    return inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside) ? undefined : inside;
  };
  const projects = async (): Promise<Project[]> => (await host()?.project.list())?.projects ?? [];

  /** The place a path belongs to: the project whose folder holds it most closely, else the workspace itself. */
  const placeOf = (path: string, all: readonly Project[]): FilePlace => {
    const [owner] = all.filter(({ id, root }) => id !== WORKSPACE_OWNER_ID && root !== "" && isInside(path, root)).sort((a, b) => b.root.length - a.root.length);
    return owner ? { projectId: owner.id, path: path.slice(owner.root.length + 1) } : { projectId: WORKSPACE_OWNER_ID, path };
  };

  const search = async (words: readonly string[], prose: CardProse, { projectId, task, cwd }: SearchFrom): Promise<FoundNames | undefined> => {
    const pomade = host();
    if (!pomade) return undefined;
    const listed = await pomade.project.list();
    const all = listed.projects;
    const group = groupList(listed).groups.find(({ id }) => id === projectId);
    // Pomade looks from a project. From any of the group's, its own files and the others' are the group's.
    const from = group ? (group.projects[0]?.id ?? WORKSPACE_OWNER_ID) : projectId;
    const rootOf = (id: string): string => all.find((project) => project.id === id)?.root ?? "";
    // A task that has landed names a worktree that is gone.
    const copy = task?.worktreeDir !== undefined && existsSync(join(workspace, task.worktreeDir)) ? task.worktreeDir : undefined;
    const copyRoot = rootOf(task?.projectId ?? "");

    /** The word as a path of the workspace, one in the crewmate's worktree as its project's. */
    const askedAs = (word: string): string | undefined => {
      const isRelative = /^\.\.?\//.test(word) && cwd !== undefined && existsSync(resolve(cwd, word));
      const absolute = word.startsWith("~/") ? join(homedir(), word.slice(2)) : isRelative ? resolve(cwd, word) : isAbsolute(word) ? word : undefined;
      if (absolute === undefined) return word;
      const path = inWorkspace(absolute);
      return path !== undefined && copy !== undefined && isInside(path, copy) ? joinPath(copyRoot, relative(copy, path)) : path;
    };
    const asked = words.flatMap((word) => {
      const path = askedAs(word);
      return path === undefined ? [] : [{ word, path }];
    });

    const [answers, own] = await Promise.all([
      pomade.files.findByName({ words: asked.map(({ path }) => path), projectId: from }),
      copy === undefined ? [] : git.files(join(workspace, copy)).then((files) => files.map((file) => ({ file, path: joinPath(copyRoot, file) }))),
    ]);

    /** The files the crewmate has under this name. */
    const inCopy = (path: string): string[] => {
      const word = parseNameWord(path);
      if (!word || copy === undefined) return [];
      const matches = nameWordMatcher(word);
      return own.filter((each) => matches(each.path, "file") && hasName(path, each.path) && isFile(join(workspace, copy, each.file))).map((each) => each.path);
    };
    const places = new Map<string, FilePlace[]>();
    const matched = new Set<string>();
    asked.forEach(({ word, path }, at) => {
      const answer = answers[at];
      const mine = inCopy(path);
      if (mine.length > 0 || (answer && answer.matches.length > 0)) matched.add(word);
      const files = mine.length > 0 ? mine : nearestFiles(path, answer, group !== undefined);
      const exact = files.filter((file) => file === path);
      const chosen = exact.length > 0 ? exact : files;
      if (chosen.length > PLACES_MAX) places.set(word, []);
      else if (chosen.length > 0) places.set(word, chosen.map((file) => placeOf(file, all)));
    });

    // Pomade's search passes by what the workspace ignores, so the disk is asked before an agent is told.
    const folders = [workspace, ...(group?.projects ?? [{ root: rootOf(projectId) }]).map(({ root }) => join(workspace, root)), ...(copy === undefined ? [] : [join(workspace, copy)]), ...(cwd === undefined ? [] : [cwd])];
    const pathOf = new Map(asked.map(({ word, path }) => [word, path]));
    const isThere = (word: string): boolean => {
      const path = pathOf.get(word);
      // Outside the workspace, or not looked for: nothing is known of it.
      return path === undefined || matched.has(word) || folders.some((folder) => existsSync(resolve(folder, path)));
    };
    return { places, notThere: writtenPaths(namesInProse(prose), isThere) };
  };

  return {
    async find(prose, from) {
      const words = wordsInProse(prose).slice(0, WORDS_MAX);
      if (words.length === 0) return { places: new Map(), notThere: [] };
      let late: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          search(words, prose, from),
          new Promise<undefined>((done) => {
            late = setTimeout(() => done(undefined), searchMs);
          }),
        ]);
      } catch (error) {
        say(`the files a card names were not looked for: ${String(error)}`);
        return undefined;
      } finally {
        clearTimeout(late);
      }
    },
    async shown(links) {
      if (links.length === 0) return [];
      const all = await projects().catch(() => []);
      // A project that is gone keeps its links' names: a press says that the file is not found.
      return links.map(({ name, places }) => ({ name, paths: places.map(({ projectId, path }) => joinPath(all.find(({ id }) => id === projectId)?.root ?? "", path)) }));
    },
    async fileAt({ projectId, path }, task) {
      const copy = task?.projectId === projectId ? task.worktreeDir : undefined;
      if (copy !== undefined) {
        const own = joinPath(copy, path);
        // Pomade opens nothing in the workspace's own `.pomade`, where the Workspace project's worktrees are.
        if (!isPomadeFolderPath(own) && isFile(join(workspace, own))) return { status: "ok", path: own, projectId };
      }
      const root = projectId === WORKSPACE_OWNER_ID ? "" : (await projects()).find(({ id }) => id === projectId)?.root;
      if (root === undefined) return { status: "missing" };
      const now = joinPath(root, path);
      return isFile(join(workspace, now)) ? { status: "ok", path: now, projectId } : { status: "missing" };
    },
  };
}

const lastOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
/** Pomade also finds `main.ts` for `main`. On a card such a word is most often no file. */
const hasName = (word: string, path: string): boolean => foldName(lastOf(word)) === foldName(lastOf(path));

/** The files at the nearest level that has one, a group's projects being one level for its Group Leader: more than a menu takes where Pomade's answer was cut short within it. */
function nearestFiles(word: string, answer: WordMatches | undefined, ofGroup: boolean): string[] {
  if (!answer) return [];
  const levelOf = ({ level }: NameMatch): NameMatch["level"] => (ofGroup && level === "project" ? "group" : level);
  const files = answer.matches.filter(({ kind, path }: NameMatch) => kind === "file" && hasName(word, path));
  const [nearest] = files;
  if (!nearest) return [];
  const level = levelOf(nearest);
  // The rest of a cut answer may be folders; so many matches are no name of one file either way.
  const last = answer.matches.at(-1);
  const isCut = answer.more && last !== undefined && levelOf(last) === level;
  return (isCut ? answer.matches : files).filter((file) => levelOf(file) === level).map(({ path }) => path);
}
