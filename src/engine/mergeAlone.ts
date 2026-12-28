// What the crew of a group merges into main without the Owner, while it works in its own sessions: what a settings page
// asks of the backend. Types and names only.

/** `low`: what its crewmate rated low on everything. A standing direction that asks goes before any of them. */
export const MERGE_ALONE = ["nothing", "low", "everything"] as const;
export type MergeAlone = (typeof MERGE_ALONE)[number];

export const MERGE_ALONE_METHODS = {
  /** `MergeAloneParams` → `MergeAloneAnswer`. */
  read: "engine.mergeAlone.read",
  /** `MergeAloneParams` with a `choice` → `MergeAloneAnswer`. Refused, with the reason, while the group's settings file cannot be read. */
  write: "engine.mergeAlone.write",
} as const;

/** Crew's event, `{}`: a group's choice was made on a page. */
export const MERGE_ALONE_CHANGED = "engine.mergeAlone.changed";

export type MergeAloneParams = { groupId: string };
/** What counts now. `problem`: why it is `nothing` though the group's settings file says something else, a sentence for the Owner. */
export type MergeAloneAnswer = { choice: MergeAlone; problem: string | null };
