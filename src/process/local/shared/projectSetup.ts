// Crew's stand-in for the outcome types the ported wakes read from upstream `src/shared/projectSetup.ts`,
// whose setup of a project is mechanism.

export type ProjectSetupRowOutcome =
  | { outcome: "added"; name: string; repoId: string; settings: string; reason?: string }
  | { outcome: "already"; name: string; repoId: string }
  | { outcome: "not-ticked"; name: string }
  | { outcome: "failed"; name: string; reason: string };

export type ProjectSetupOutcome = "added" | "already" | "not-now" | "failed";
