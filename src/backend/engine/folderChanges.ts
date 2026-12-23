// Where the shell lock can't be on (`readOnlyFolders.ts`), Crew looks at the read-only folders itself: as they are when
// a crewmate's turn begins, and again when it ends. What differs is told on a card. Crew can't see who changed a file,
// so the card says when it changed, and a change of the Owner's own in that time is named too.
//
// A file counts as changed when its size, its time, its mode or its place on the disk differ; its content is not read.
// Git's own folder counts by what git points at, because reading a repository already renews other files there.

import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";

import type { EngineAtWork, EngineNote } from "../../engine/contract.ts";
import type { LockedFolder } from "./readOnlyFolders.ts";

/** More files than this are not compared one by one. */
const MOST_FILES = 200_000;
/** So many are named on the card. */
const NAMED = 12;
/** What of `.git` tells a change: the branches, the commit that is out, the settings and what git runs by itself. */
const OF_GIT = ["HEAD", "packed-refs", "config", "refs", "hooks"];

type Look = { files: Map<string, string>; whole: boolean };
export type Changed = { folder: string; added: string[]; changed: string[]; removed: string[] };

export type FolderChangesOptions = {
  folders: () => readonly LockedFolder[];
  /** Whether the commands of work in this folder run without the lock now. */
  isUnlockedIn: (project: string) => boolean;
  /** The project's name, by its folder. */
  nameOf: (project: string) => string;
  tell: (note: EngineNote) => Promise<void> | void;
  say: (words: string) => void;
  mostFiles?: number;
};

export type FolderChanges = {
  /** Who works now, told whenever it changed. */
  heard: (now: EngineAtWork) => void;
  /** Ends when every look that was begun is done. */
  settled: () => Promise<void>;
};

async function look({ path: root, open }: LockedFolder, most: number): Promise<Look> {
  const files = new Map<string, string>();
  const skipped = new Set(open);
  let whole = true;
  const walk = async (folder: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(folder, { withFileTypes: true });
    } catch (error) {
      // Removed meanwhile, or closed to Crew as it is to the crew.
      if (["ENOENT", "EACCES", "EPERM", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return;
      throw error;
    }
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (skipped.has(path)) continue;
      if (files.size >= most) {
        whole = false;
        return;
      }
      const inGit = basename(folder) === ".git";
      if (inGit && !OF_GIT.includes(entry.name)) continue;
      const info = await lstat(path).catch(() => undefined);
      if (!info) continue;
      if (info.isDirectory()) {
        // An empty folder made or removed is a change too.
        files.set(`${relative(root, path)}/`, `folder ${info.mode}`);
        await walk(path);
        // Git renews `HEAD` and `packed-refs` with the same words.
      } else files.set(relative(root, path), inGit ? createHash("sha256").update(await readFile(path).catch(() => "")).digest("hex") : `${info.size} ${info.mtimeMs} ${info.ctimeMs} ${info.mode} ${info.ino}`);
    }
  };
  await walk(root);
  return { files, whole };
}

function differ(folder: string, before: Look, after: Look): Changed {
  const added = [...after.files.keys()].filter((path) => !before.files.has(path));
  const changed = [...after.files].filter(([path, is]) => before.files.has(path) && before.files.get(path) !== is).map(([path]) => path);
  const removed = [...before.files.keys()].filter((path) => !after.files.has(path));
  return { folder, added, changed, removed };
}

function lines({ added, changed, removed }: Changed): string[] {
  const all = [...added.map((path) => `Added: ${path}`), ...changed.map((path) => `Changed: ${path}`), ...removed.map((path) => `Removed: ${path}`)];
  return all.length <= NAMED ? all : [...all.slice(0, NAMED), `And ${all.length - NAMED} more.`];
}

export function folderChanges({ folders, isUnlockedIn, nameOf, tell, say, mostFiles = MOST_FILES }: FolderChangesOptions): FolderChanges {
  type Turn = { project: string; before: Promise<Map<string, Look>> };
  const turns = new Map<string, Turn>();
  const working = new Set<Promise<void>>();

  const lookAtAll = async (): Promise<Map<string, Look>> => {
    const looks = new Map<string, Look>();
    for (const folder of folders()) {
      const seen = await look(folder, mostFiles);
      if (!seen.whole) say(`${folder.path} has more than ${mostFiles} files, so changes in it are not all found`);
      looks.set(folder.path, seen);
    }
    return looks;
  };
  const follow = (what: Promise<void>): void => {
    const done = what.catch((error: unknown) => say(`the read-only folders were not compared: ${error instanceof Error ? error.message : String(error)}`)).finally(() => working.delete(done));
    working.add(done);
  };

  const compare = async (lane: string, { project, before }: Turn): Promise<void> => {
    const [was, is] = [await before, await lookAtAll()];
    const found = [...is].flatMap(([path, now]) => {
      const then = was.get(path);
      // Locked only since: there is nothing to compare it with.
      if (!then) return [];
      const each = differ(path, then, now);
      // Cut off at different files, a big folder would seem to have lost and won some.
      const sure = then.whole && now.whole ? each : { ...each, added: [], removed: [] };
      return sure.added.length + sure.changed.length + sure.removed.length > 0 ? [sure] : [];
    });
    for (const each of found) {
      const name = nameOf(each.folder);
      const id = createHash("sha256").update(`${lane}\0${JSON.stringify(each)}`).digest("hex").slice(0, 16);
      await tell({
        id: `card-read-only-${id}`,
        title: `Files changed in ${name}, which is read-only`,
        paragraphs: [
          `They changed while a crewmate worked in ${nameOf(project)}. Its commands run without the guard there, because that project's checks start a browser or an app. If you changed the files yourself, all is well.`,
          ...lines(each),
        ],
        task: lane,
      });
    }
  };

  return {
    heard(now) {
      const at = new Map(now.turns.flatMap(({ lane, project }) => (project !== undefined && isUnlockedIn(project) ? [[lane, project] as const] : [])));
      for (const [lane, turn] of [...turns]) {
        // A command that goes on after the turn is still that crewmate's: the look waits for it.
        if (at.has(lane) || now.background) continue;
        turns.delete(lane);
        follow(compare(lane, turn));
      }
      for (const [lane, project] of at) {
        if (turns.has(lane)) continue;
        const before = lookAtAll();
        // Said when it is compared.
        before.catch(() => undefined);
        turns.set(lane, { project, before });
      }
    },
    async settled() {
      while (working.size > 0) await Promise.all(working);
    },
  };
}
