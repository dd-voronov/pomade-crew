// Crew's stand-in for the outcome type the ported wakes read from upstream `src/shared/writeAsk.ts`,
// whose asks to write somewhere outside are mechanism.

export type WriteAskOutcome =
  | { kind: "answered"; status: number; requestId: string | null }
  | { kind: "ran" }
  | { kind: "allowed" }
  | { kind: "unknown"; why: string }
  | { kind: "refused"; why: string; confirming?: string; declined?: true }
  | { kind: "filed"; task: string; started: boolean; start?: string };
