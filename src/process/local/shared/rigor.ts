// Crew's stand-in for the verdict type the ported messages read from upstream `src/shared/rigor.ts`,
// which upstream derives from a zod schema.

export type ReviewVerdict = "pass" | "findings" | "blocked";
