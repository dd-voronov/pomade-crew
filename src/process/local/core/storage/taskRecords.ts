// Crew's stand-in for the task record types the ported messages read from upstream
// `src/core/storage/taskRecords.ts`. Upstream a record is the app's stored task; the messages and a
// side-effect task's brief read only the facts typed here, which their caller passes in.

/** A standing approval of a task's merge: who issued it and the version it covers. */
export type MergeAuthorization = {
  issuer: "captain" | "autonomy" | "direction";
  questionHead?: string;
  approvedHead?: string;
  /** The versions the approval moved on to since, oldest first. */
  lineage?: { toHead: string }[];
};

/** The facts of a task's record the ported messages name. */
export type TaskRecord = {
  id?: string;
  key?: string;
  title?: string;
  status?: "open" | "active" | "done" | "dropped";
  closedReason?: string | null;
  outcome?: string | null;
  outcomeSummary?: string | null;
  shape?: { unsafe_data_reader?: boolean } | null;
  repoId?: string;
  delivery?: {
    prNumber?: number;
    changeLabel?: string;
    /** The commit its merge made, once it merged. */
    mergedSha?: string;
  };
};

/** A card the app refused for a task, and why. */
export type CardRefusal = {
  at: number;
  title: string;
  reason: "checks" | "ci-cap" | "review" | "shape" | "other";
  why: string;
};
