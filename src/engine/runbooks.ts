// The runbooks in Crew's settings while the crew works in its own sessions: what the page asks of the backend.

export const RUNBOOK_METHODS = {
  /** No parameters → `RunbookLists | null`: null while no group's engine runs, which is the one that knows. */
  list: "runbooks.list",
  /** `{ id, on }` → `RunbookLists`. Turning one of the Owner's own on turns off the built-in it was copied from. */
  set: "runbooks.set",
  /** `{ id }` → `{ path }`: its text as one file, from the workspace's folder, written anew. */
  text: "runbooks.text",
  /** No parameters → `{ path }`: the folder of the Owner's own, from the workspace's folder, made when missing. */
  folder: "runbooks.folder",
} as const;

/** `{}`: a switch was turned or a runbook copied, by whatever hand. */
export const RUNBOOKS_CHANGED = "runbooks.changed";

export type RunbookRow = { id: string; name: string; description: string; on: boolean };
/** One whose switch is locked, with the words that say why. */
export type LockedRunbook = { id: string; name: string; description: string; locked: string; hasText: boolean };
export type OwnRunbook = RunbookRow & {
  /** Why it cannot be read; it is off then, and stays so. */
  error?: string;
};
export type RunbookLists = { builtIn: RunbookRow[]; notYet: LockedRunbook[]; own: OwnRunbook[] };
