// What Crew's backend answers about the engine's work in the projects, while the setting `sessions` is `own`: the work
// that was kept when its task ended without landing. Types and names only, so any side may read it.

import type { Access, ProjectAccess } from "../groups/api.ts";

export const WORK_METHODS = {
  /** `KeptWorkParams` → `KeptWorkAnswer`: what waits in the projects of a group, or in one, the newest first; or what is kept of one task. */
  kept: "work.kept",
  /** `BringBackParams` → `BringBackAnswer`: puts kept work on a branch of the project. Asked again, it names the same branch. */
  bringBack: "work.bringBack",
  /** `DeleteKeptParams` → `DeleteKeptAnswer`: takes kept work out of the project's git for good. No branch and no file is touched. */
  deleteKept: "work.deleteKept",
  /** `LeftOutParams` → `LeftOutAnswer`: the copies of private files Crew took out of a task's branch, and those the Owner put back. */
  leftOut: "work.leftOut",
  /** `PutBackParams` → `PutBackAnswer`: the Owner wants these in it all the same. The crewmate shows its card again, with them. */
  putBack: "work.putBack",
  /** `PutBackParams` → `PutBackAnswer`: the Owner takes that word back, the same way. */
  leaveOut: "work.leaveOut",
  /** `ProjectChoicesParams` → `ProjectChoicesAnswer`: what the crew may do in each project of a group. */
  projects: "work.projects",
  /** `ChooseProjectParams` → `ProjectChoicesAnswer`: the Owner's act; it holds from the crew's next command on. */
  choose: "work.choose",
} as const;

/** Published when work may have been kept, was brought back or deleted; the payload is `{}`. */
export const WORK_CHANGED = "work.changed";

/** No more than these are named, the newest. The others stay kept. */
export const KEPT_SHOWN = 100;

/** `task`: what is kept of that one alone, and also when it was brought back; without it only what still waits is named. */
export type KeptWorkParams = { groupId: string; projectId?: string; task?: string };
/** The work of a task that ended without landing: its commits, and all that was not committed as one more on top. */
export type KeptWork = {
  projectId: string;
  /** The task's id in the engine. */
  task: string;
  /** Null when no engine that runs knows the task any more. */
  key: string | null;
  title: string | null;
  /** The hidden name git has it under in the project, and the commit. `git log <ref>` shows it there. */
  ref: string;
  commit: string;
  /** ms */
  keptAt: number;
  /** The branch it was brought back on. `isThere` false: that branch is gone, or does not have the work any more. */
  back: { branch: string; isThere: boolean } | null;
};
export type KeptWorkAnswer = {
  kept: KeptWork[];
  /** How many more there are. */
  more: number;
  /** The projects that could not be looked at, each with a sentence. */
  unread: { projectId: string; reason: string }[];
};

export type BringBackParams = { projectId: string; groupId: string; task: string };
export type BringBackAnswer =
  /** `isNew` false: it was brought back before. The project's own files and the branch it is on are not touched. */
  | { status: "done"; branch: string; commit: string; isNew: boolean }
  /** Nothing is kept of such a task there. */
  | { status: "missing" };

/** `commit` as `work.kept` named it: what was kept anew since is another piece of work. */
export type KeptItem = { projectId: string; task: string; commit: string };
export type DeleteKeptParams = { groupId: string; items: KeptItem[] };
/**
 * `missing`: nothing is kept of such a task there. `changed`: something else is by now. `locked`: another program holds the
 * repository. `read-only`: the crew may only read in the project. `no-repository`: its folder is gone, or has no git of its
 * own. `no-project`: it is not in the group. `failed`: git refused it for another reason. With all of these the work is as it was.
 */
export type NotDeleted = "missing" | "changed" | "locked" | "read-only" | "no-repository" | "no-project" | "failed";
export type DeleteKeptAnswer = { results: (KeptItem & { status: "deleted" | NotDeleted })[] };

export type LeftOutParams = { groupId: string; task: string };
/**
 * `path` is in the project; `original` the private file, from the workspace when it is in it. `same`: the very same
 * content. `back`: the Owner wants it to land. `waits`: the branch follows that choice with its next version, and the one
 * the Owner sees is from before it.
 */
export type LeftOutFile = { path: string; hash: string; original: string; same: boolean; back: boolean; waits: boolean };
export type LeftOutAnswer = { files: LeftOutFile[] };

/** Files as `work.leftOut` names them: another content under the same path is another file. */
export type PutBackParams = { groupId: string; task: string; files: { path: string; hash: string }[] };
/** `told` false: they are chosen, but the crewmate could not be asked for a new card; the next one it shows has them. */
export type PutBackAnswer = { files: { path: string; hash: string }[]; told: boolean };

export type ProjectChoicesParams = { groupId: string };
export type ProjectChoice = {
  projectId: string;
  /** `read-only`: the crew reads there and changes nothing. */
  access: Access;
  worksIn: ProjectAccess["worksIn"];
  /** Its checks start a browser or an app, which can't run under the lock on the group's read-only projects. */
  runsBrowsers: boolean;
  /** So work there runs without that lock now, and Crew compares the read-only projects after each turn. */
  compared: boolean;
};
export type ProjectChoicesAnswer = { projects: ProjectChoice[] };
/** What is left out stays as it is. */
export type ChooseProjectParams = { groupId: string; projectId: string; access?: Access; runsBrowsers?: boolean };
