// Crew's stand-in for the repetition types the ported turn wakes read from upstream
// `src/shared/toolCompletion.ts`.

export type RepetitionOutcome = "worked" | "failed" | "unknown";

export type RepetitionNotice = {
  identity: string;
  toolName: string;
  count: number;
  outcome: RepetitionOutcome;
  first: { source: string; callId: string; at: number };
  latest: { source: string; callId: string; at: number };
};
