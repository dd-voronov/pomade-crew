// Crew's stand-in for the rigor and verdict types the ported text reads from upstream
// `src/shared/rigor.ts`, which upstream derives from zod schemas.

export type ReviewVerdict = "pass" | "findings" | "blocked";

/** How much care a task's change takes. */
export type Rigor = "quick" | "standard" | "reviewed";
