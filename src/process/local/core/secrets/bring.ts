// Crew's stand-in for the ended-bring type the ported wakes read from upstream `src/core/secrets/bring.ts`.

export type BringOutcome = "kept" | "skipped" | "not-found" | "empty" | "too-large" | "not-text" | "changed";

export type BroughtSecret = {
  name: string;
  place: string;
  outcome: BringOutcome;
  ref?: string;
  version?: number;
};

export type SecretBringEnded =
  | { bring: string; state: "kept"; secrets: BroughtSecret[] }
  | { bring: string; state: "not-brought" }
  | { bring: string; state: "failed"; exitCode?: number; signal?: string; why: string }
  | { bring: string; state: "changed" }
  | { bring: string; state: "expired" }
  | { bring: string; state: "withdrawn"; why: string };
