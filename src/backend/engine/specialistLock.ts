// What holds a specialist to its place. Its file tools ask `refusal` before each write, and its shell commands run in a
// macOS sandbox, whose profile is written here as its session opens: they read what they like, write in the place
// alone, and reach no network and no other program of the Mac. What the profile does not name is denied. Everything else
// the specialist wants waits for the Owner's yes (docs/SPECIALISTS.md).
//
// In a working copy of its own it may delete, for the Owner's Accept brings its changes in and the rest is thrown away. In
// the project's own folder it may not.

import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

import type { EngineSpecialistPlace } from "../../engine/contract.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { isInside, realOf } from "./readOnlyFolders.ts";

/** Services every program asks for as it starts: the user's name, the log, the folder for temporary files. None of them sends anything on. */
const SERVICES = ["com.apple.system.opendirectoryd.libinfo", "com.apple.system.opendirectoryd.membership", "com.apple.system.logger", "com.apple.logd", "com.apple.system.notification_center", "com.apple.bsd.dirhelper"];

const quoted = (path: string): string => `"${path.replace(/[\\"]/g, "\\$&")}"`;
const plain = (path: string): string => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A pattern of the profile, over whole paths. */
const pattern = (source: string): string => `(regex #"${source.replace(/"/g, '\\"')}")`;

/** What a program needs to run at all, and to read. */
const RUNS = [
  "(version 1)",
  "(deny default)",
  "(allow process-exec*)",
  "(allow process-fork)",
  "(allow process-info* (target same-sandbox))",
  "(allow signal (target same-sandbox))",
  "(allow sysctl-read)",
  "(allow file-read*)",
  `(allow mach-lookup ${SERVICES.map((name) => `(global-name ${quoted(name)})`).join(" ")})`,
  '(allow ipc-posix-shm-read-data (ipc-posix-name "apple.shm.notification_center"))',
  '(allow file-write-data (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty") (literal "/dev/dtracehelper"))',
  '(allow file-ioctl (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))',
];

/** For the process that runs a program's script: it reads and answers its parent. */
export const programProfile = (): string => `${RUNS.join("\n")}\n(deny process-fork)\n`;

export type SpecialistRules = {
  place: EngineSpecialistPlace;
  /** Folders in the place that are not the specialist's to change, whole paths. */
  closed: readonly string[];
};

/**
 * The last rule that fits wins, but one that names a single operation beats a later one for all of them, so what may be
 * deleted again is named with `file-write-unlink`. All paths are real ones: the sandbox judges a file by where it lies,
 * whatever link led to it.
 */
export function specialistProfile({ place, closed }: SpecialistRules): string {
  const cwd = realOf(place.cwd);
  const own = place.own.map(realOf);
  const writes = place.where === "none" ? own : [cwd, ...own];
  return [
    ...RUNS,
    ...writes.map((path) => `(allow file-write* (subpath ${quoted(path)}))`),
    ...(place.where === "none"
      ? []
      : [
          // The place itself is not renamed or removed, nor is anything that lies in the project's own folder.
          `(deny file-write-unlink (${place.where === "folder" ? "subpath" : "literal"} ${quoted(cwd)}))`,
          // What git, an editor or an agent would run or obey later.
          `(deny file-write* ${pattern(`^${plain(cwd)}/(.*/)?\\.[^/]+(/.*)?$`)})`,
          ...own.filter((path) => isInside(cwd, path)).map((path) => `(allow file-write* file-write-unlink (subpath ${quoted(path)}))`),
          ...gitFoldersOf(cwd).flatMap(commitRules),
        ]),
    ...closed.map(realOf).flatMap((path) => (own.some((each) => isInside(path, each)) ? [] : [`(deny file-write* (subpath ${quoted(path)}))`])),
    // A link made or moved now would lead a later write, of a program outside, out of the place.
    "(deny file-write-create (vnode-type SYMLINK))",
    "(deny file-write-unlink (vnode-type SYMLINK))",
    "(deny file-link)",
    "(deny network*)",
    "",
  ].join("\n");
}

type GitFolder = { git: string; common: string; branch: string | undefined };

/** The repositories whose files lie in the place: its own, and one of a folder right in it. */
function gitFoldersOf(cwd: string): GitFolder[] {
  const inside = whenThere(() => readdirSync(cwd, { withFileTypes: true })) ?? [];
  return [cwd, ...inside.filter((each) => each.isDirectory() && !each.name.startsWith(".")).map(({ name }) => join(cwd, name))].flatMap((folder) => {
    try {
      const at = join(folder, ".git");
      const there = whenThere(() => statSync(at));
      if (!there) return [];
      const named = there.isDirectory() ? at : /^gitdir: (.+)$/m.exec(readFileSync(at, "utf8"))?.[1];
      if (named === undefined) return [];
      const git = realOf(resolve(folder, named));
      const common = whenThere(() => readFileSync(join(git, "commondir"), "utf8"))?.trim();
      const branch = /^ref: (refs\/heads\/.+)$/m.exec(readFileSync(join(git, "HEAD"), "utf8"))?.[1]?.trim();
      return [{ git, common: common ? realOf(resolve(git, common)) : git, branch }];
    } catch {
      // Without its rules a commit there is stopped.
      return [];
    }
  });
}

/**
 * What `git add` and `git commit` write on the branch that is checked out: never the settings, the hooks or another branch. Git also
 * says that it can't lock AUTO_MERGE, which it clears after each commit, and commits all the same: its way there leads over
 * a lock on every branch of the project.
 */
function commitRules({ git, common, branch }: GitFolder): string[] {
  const files = [join(git, "index"), join(git, "index.lock"), join(git, "COMMIT_EDITMSG"), join(git, "HEAD.lock"), join(git, "logs/HEAD")];
  if (branch !== undefined) for (const each of [join(common, branch), join(common, `${branch}.lock`), join(common, "logs", branch)]) files.push(each);
  const objects = `^${plain(join(common, "objects"))}`;
  return [
    `(allow file-write* file-write-unlink ${files.map((path) => `(literal ${quoted(path)})`).join(" ")})`,
    // New objects come in; one that is there is neither changed nor removed.
    `(allow file-write-create file-write-mode ${pattern(`${objects}/[0-9a-f][0-9a-f](/[0-9a-f]+)?$`)})`,
    `(allow file-write* file-write-unlink ${pattern(`${objects}/([0-9a-f][0-9a-f]/)?tmp_obj_[^/]*$`)})`,
  ];
}

export type SpecialistLock = {
  /** The file with the profile for the commands of a session, written now; undefined where no command can be held. */
  shell: (place: EngineSpecialistPlace) => string | undefined;
  /** The same for the process of its program. */
  program: () => string | undefined;
  /** Why a file is not the specialist's to write, or undefined when it is. */
  refusal: (place: EngineSpecialistPlace, path: string) => string | undefined;
  /** Why it can't work in this folder, or undefined. */
  closedTo: (cwd: string) => string | undefined;
};

export type SpecialistLockOptions = {
  workspace: string;
  /** Where the profiles lie, a folder no specialist can write to. */
  state: string;
  /** Whole paths that stay closed inside any place: other projects, what the crew only reads, Crew's own files. */
  closed: () => readonly string[];
  platform?: NodeJS.Platform;
};

export function specialistLock({ workspace, state, closed, platform = process.platform }: SpecialistLockOptions): SpecialistLock {
  const root = realOf(workspace);
  const put = (name: string, text: string): string => {
    const file = join(state, name);
    mkdirSync(state, { recursive: true });
    if (whenThere(() => readFileSync(file, "utf8")) !== text) writeWhole(file, text);
    return file;
  };
  /** Those that lie in the place. A folder that holds the place itself doesn't close it. */
  const closedIn = (cwd: string): string[] => [...new Set(closed().map(realOf))].filter((path) => path !== cwd && isInside(cwd, path));
  const lock: SpecialistLock = {
    shell(place) {
      if (platform !== "darwin") return undefined;
      return put(`${place.task.replace(/[^\w-]/g, "_")}.sb`, specialistProfile({ place, closed: closedIn(realOf(place.cwd)) }));
    },
    program: () => (platform === "darwin" ? put("program.sb", programProfile()) : undefined),
    refusal(place, path) {
      const cwd = realOf(place.cwd);
      const real = realOf(resolve(cwd, path));
      if (place.own.map(realOf).some((own) => isInside(own, real) && own !== real)) return undefined;
      if (place.where === "none") return "You only answer, so no file outside your temporary folders is yours to write.";
      if (!isInside(cwd, real) || real === cwd) return `${real} lies outside your place, ${cwd}.`;
      if (relative(cwd, real).split(sep).some((part) => part.startsWith("."))) return "A name that starts with a dot is a setting, which others obey later.";
      const other = closedIn(cwd).find((folder) => isInside(folder, real));
      if (other !== undefined) return `${other} is not yours to change.`;
      // Another name of a file that lies elsewhere.
      if ((whenThere(() => statSync(real))?.nlink ?? 1) > 1) return `${real} is a file with more than one name, so it may lie outside your place too.`;
      return undefined;
    },
    closedTo(cwd) {
      const real = realOf(cwd);
      if (isInside(real, root)) return "The workspace's own folder holds every project, so name a folder of its own for the specialist.";
      for (const own of ["Agents", "Apps"]) if (isInside(join(root, own), real)) return `${own} is not a specialist's to work in.`;
      const part = relative(root, real).split(sep).find((each) => each.startsWith(".") && each !== "..");
      return isInside(root, real) && part !== undefined ? `${part} starts with a dot: a specialist changes no settings.` : undefined;
    },
  };
  return lock;
}
