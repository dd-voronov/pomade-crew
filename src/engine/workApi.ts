// What Crew's backend answers about the engine's work in the projects, while the setting `sessions` is `own`: the work
// that was kept when its task ended without landing. Types and names only, so any side may read it.

export const WORK_METHODS = {
  /** `KeptWorkParams` → `KeptWorkAnswer`: what is kept in the projects of a group, or in one; the newest first. */
  kept: "work.kept",
  /** `BringBackParams` → `BringBackAnswer`: puts kept work on a branch of the project. Asked again, it names the same branch. */
  bringBack: "work.bringBack",
} as const;

/** No more than these are named, the newest. The others stay kept. */
export const KEPT_SHOWN = 100;

export type KeptWorkParams = { groupId: string; projectId?: string };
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
  /** The branch it was brought back on, while there is one. */
  branch: string | null;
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
