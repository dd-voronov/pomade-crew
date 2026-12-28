// The lock on the projects the Owner added for reading: no crewmate of their group changes a file there. Three things
// hold it. The engine's file tools ask `lockOf` before they write. Its shell commands run in a macOS sandbox, whose
// profile is a file here that each command reads anew, so the Owner's choice holds from the next command on. And work
// that would change something is not started there (`folders.ts`).
//
// Programs that bring a sandbox of their own, as Chromium and Electron do, don't start inside another one. A project
// whose checks need them has the choice `runsBrowsers`: its commands run without the lock, and `folderChanges.ts`
// compares the folders after each turn instead.

import { mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { EngineReadOnly } from "../../engine/contract.ts";
import type { GroupProject } from "../../groups/api.ts";
import { ownerFolderOf } from "../../tasks/record.ts";
import type { Git } from "../git.ts";
import { accessFolderOf, accessOf } from "../projectAccess.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

/** For the sessions that work in no project, such as the Group Leader's. */
const NO_PROJECT = "no-project.sb";
const RETRY_MS = 30_000;

export type LockedFolder = {
  path: string;
  /** What inside it is open for work: projects, and the engine's own working copies. */
  open: string[];
};

export type ReadOnlyLock = EngineReadOnly & {
  /** Reads the Owner's choices again; the files are written when it ends. Never rejects. */
  refresh: () => Promise<void>;
  /** What is locked now. */
  folders: () => LockedFolder[];
  /** Whether the shell commands of work in this project's folder run without the lock, while something is locked. */
  isUnlockedIn: (project: string) => boolean;
  stop: () => void;
};

export type ReadOnlyLockOptions = {
  workspace: string;
  /** Where the engine keeps its working copies and data. */
  engineFolder: string;
  /** The folder of the profiles, in the engine's data. */
  state: string;
  /** Files that hold other choices of the Owner's for the group. */
  closed?: readonly string[];
  projects: () => readonly GroupProject[];
  git: Pick<Git, "repoProblem">;
  /** A project that was locked is open for work: tasks may wait for it. */
  opened?: () => void;
  say: (words: string) => void;
  platform?: NodeJS.Platform;
};

const browsersFile = (workspace: string, { id }: Pick<GroupProject, "id">): string => join(accessFolderOf(workspace), `${ownerFolderOf(id)}.browsers.json`);

/** Whether the Owner said that the project's checks start a browser or an app. */
export function runsBrowsers(workspace: string, project: Pick<GroupProject, "id">): boolean {
  try {
    return (JSON.parse(whenThere(() => readFileSync(browsersFile(workspace, project), "utf8")) ?? "{}") as { browsers?: unknown }).browsers === true;
  } catch {
    // What can't be understood takes no lock off.
    return false;
  }
}

export function setRunsBrowsers(workspace: string, project: Pick<GroupProject, "id">, runs: boolean): void {
  const file = browsersFile(workspace, project);
  if (!runs) return rmSync(file, { force: true });
  mkdirSync(accessFolderOf(workspace), { recursive: true });
  writeWhole(file, `${JSON.stringify({ format: 1, browsers: true }, null, 2)}\n`);
}

/** The path with every link followed; what is not there yet, under the nearest folder that is. */
export function realOf(path: string): string {
  const real = whenThere(() => realpathSync.native(path));
  if (real !== undefined) return real;
  const parent = dirname(path);
  return parent === path ? path : join(realOf(parent), basename(path));
}

export function isInside(folder: string, path: string): boolean {
  const inside = relative(folder, path);
  return inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}

const quoted = (path: string): string => `"${path.replace(/[\\"]/g, "\\$&")}"`;

/** The last rule that fits wins: an open project inside a locked one stays open, and Crew's own files stay closed. */
export function sandboxProfile(folders: readonly LockedFolder[], own: readonly string[]): string {
  if (folders.length === 0) return "";
  // A folder above a locked one that is renamed or removed would take it along.
  const above = new Set(folders.flatMap(({ path }) => {
    const all: string[] = [];
    for (let each = dirname(path); each !== dirname(each); each = dirname(each)) all.push(each);
    return all;
  }));
  const open = folders.flatMap((each) => each.open);
  return [
    "(version 1)",
    "(allow default)",
    ...folders.map(({ path }) => `(deny file-write* (subpath ${quoted(path)}))`),
    ...open.map((path) => `(allow file-write* (subpath ${quoted(path)}))`),
    ...own.map((path) => `(deny file-write* (subpath ${quoted(path)}))`),
    ...[...above].map((path) => `(deny file-write-unlink (literal ${quoted(path)}))`),
    "",
  ].join("\n");
}

export function readOnlyLock({ workspace, engineFolder, state, closed = [], projects, git, opened, say, platform = process.platform }: ReadOnlyLockOptions): ReadOnlyLock {
  let locked: LockedFolder[] = [];
  let browsers = new Set<string>();
  let retry: NodeJS.Timeout | undefined;
  let stopped = false;
  const folderOf = ({ root }: Pick<GroupProject, "root">): string => realOf(join(workspace, root));
  const fileOf = (project: GroupProject | undefined): string => join(state, project ? `${ownerFolderOf(project.id)}.sb` : NO_PROJECT);
  /** Crew's own choices and profiles: whoever wrote them would open the folders. */
  const own = [accessFolderOf(workspace), state, ...closed].map(realOf);

  const write = (): void => {
    mkdirSync(state, { recursive: true });
    const profile = sandboxProfile(locked, own);
    const put = (file: string, text: string): void => {
      if (whenThere(() => readFileSync(file, "utf8")) !== text) writeWhole(file, text);
    };
    put(fileOf(undefined), profile);
    for (const project of projects()) put(fileOf(project), browsers.has(project.id) ? "" : profile);
  };

  const refresh = async (): Promise<void> => {
    if (stopped) return;
    clearTimeout(retry);
    retry = undefined;
    let failed = false;
    const all = projects().map((project) => ({ project, path: folderOf(project) }));
    const closed = await Promise.all(
      all.map(async ({ project }) => {
        try {
          return (await accessOf({ workspace, git }, project)).access === "read-only";
        } catch (error) {
          // Until it can be told, nobody writes there.
          failed = true;
          say(`${project.name} is locked for the crew, because its folder could not be read: ${error instanceof Error ? error.message : String(error)}`);
          return true;
        }
      }),
    );
    const open = [...all.filter((_, at) => !closed[at]).map(({ path }) => path), realOf(engineFolder)];
    const before = locked;
    locked = all.filter((_, at) => closed[at]).map(({ path }) => ({ path, open: open.filter((each) => each !== path && isInside(path, each)) }));
    browsers = new Set(projects().flatMap((project) => (runsBrowsers(workspace, project) ? [project.id] : [])));
    try {
      write();
    } catch (error) {
      failed = true;
      say(`the lock of the read-only projects was not written: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (failed) retry = setTimeout(() => void refresh(), RETRY_MS).unref();
    if (before.some(({ path }) => open.includes(path))) opened?.();
  };

  /** The project whose folder, or whose worktree, `cwd` is in. */
  const projectAt = (cwd: string): GroupProject | undefined => {
    const inProject = (path: string): GroupProject | undefined =>
      projects()
        .filter((project) => isInside(folderOf(project), path))
        .sort((a, b) => b.root.length - a.root.length)[0];
    // A worktree's `.git` is a file that names its folder in the project's own `.git`.
    const pointer = whenThere(() => {
      try {
        return readFileSync(join(cwd, ".git"), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EISDIR") return undefined;
        throw error;
      }
    });
    const gitDir = /^gitdir: (.+)$/m.exec(pointer ?? "")?.[1];
    return inProject(realOf(gitDir === undefined ? cwd : resolve(cwd, gitDir)));
  };

  // One at a time, so that the last choice is the one written.
  let turn: Promise<void> = Promise.resolve();
  return {
    refresh: () => (turn = turn.then(refresh)),
    folders: () => locked,
    lockOf(path) {
      const real = realOf(path);
      const crews = own.find((each) => isInside(each, real));
      return crews ?? locked.find((each) => isInside(each.path, real) && !each.open.some((inside) => isInside(inside, real)))?.path;
    },
    shellLock: (cwd) => (platform === "darwin" ? fileOf(projectAt(cwd)) : undefined),
    isUnlockedIn: (path) => {
      if (locked.length === 0) return false;
      if (platform !== "darwin") return true;
      const project = projectAt(path);
      return project !== undefined && browsers.has(project.id);
    },
    stop() {
      stopped = true;
      clearTimeout(retry);
    },
  };
}
