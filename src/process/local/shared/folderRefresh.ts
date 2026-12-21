// Crew's stand-in for the types of upstream `src/shared/folderRefresh.ts`, which upstream derives
// from zod schemas (validation, mechanism). The values are the schemas' own.

/** Why the host could not bring a project's folder up to date after a merge. */
export type FolderRefreshCause =
  | "missing"
  | "no-origin"
  | "no-default-branch"
  | "dirty"
  | "detached"
  | "other-branch"
  | "fetch-failed"
  | "no-remote-branch"
  | "diverged"
  | "changed"
  | "fast-forward-refused"
  | "unreadable";

/** What found a project's folder in a state the host could not work with. */
export type FolderNoticed = "merge" | "start" | "branch-home" | "land" | "app-start";

/** How a folder's fetch failed, and git's own line when it said one. */
export type FetchFailure = { kind: "timeout" | "ref-update" | "transport" | "other"; said?: string };

/** How `git status` failed on a folder, and git's own line when it said one. */
export type StatusFailure = { said?: string };
