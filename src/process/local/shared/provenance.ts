// Crew's stand-in for the provenance types the ported messages read from upstream
// `src/shared/provenance.ts`, which upstream derives from zod schemas.

type LineTotals = { added: number; deleted: number };

/** A change's added and deleted lines, and those a generator wrote. */
export type RoundLines = LineTotals & { generated?: LineTotals };

export type ReviewHandoffData = {
  stage: "fix" | "proof" | "ship" | "reread" | "card" | "decision" | "decided";
  head: string;
  from: string;
  findings?: number;
  round?: number;
  lines?: RoundLines;
};
