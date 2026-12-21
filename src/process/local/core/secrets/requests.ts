// Crew's stand-in for the use receipt types the ported messages read from upstream
// `src/core/secrets/requests.ts`; running a command with secrets is mechanism.

export type UseState =
  | "waiting"
  | "executing"
  | "completed"
  | "denied"
  | "cancelled"
  | "expired"
  | "invalidated"
  | "unavailable"
  | "unknown";

/** Why a command with secrets did not run to its end, upstream's `SecretUseFailure`. */
export type UseFailure =
  | { reason: "not-started"; code: "ENOENT" | "EACCES" | "ENOEXEC" | "other" }
  | { reason: "signal"; signal: string }
  | { reason: "task-command" | "missing-beside" | "read-only-copy" | "names-copy" };

export type UseReceipt = {
  request: string;
  state: UseState;
  exitCode?: number;
  filesRemoved?: number;
  reason?: "confirmation";
  failure?: UseFailure;
};

export type EndedUseReceipt = UseReceipt & { state: Exclude<UseState, "waiting" | "executing"> };
