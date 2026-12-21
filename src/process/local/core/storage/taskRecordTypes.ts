// Crew's stand-in for the record types the ported messages read from upstream
// `src/core/storage/taskRecordTypes.ts`.

/** What holds a task's merge, by its saved name. */
export type MergeWait =
  | "conflict"
  | "repair"
  | "evidence"
  | "checks"
  | "protected"
  | "review"
  | "computing"
  | "draft"
  | "sign-in"
  | "transient"
  | "outcome"
  | "refused"
  | "open-work"
  | "guidance"
  | "queue"
  | "host-queue"
  | "host-removed"
  | "questions";
