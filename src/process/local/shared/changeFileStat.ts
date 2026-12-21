// Crew's stand-in for the changed file type the ported merge question reads from upstream
// `src/shared/changeFileStat.ts`, which upstream derives from zod schemas: one file of a change,
// with its line counts and the tests it adds, removes and skips.

export type ChangeFileStat = {
  path: string;
  status: "A" | "D" | "M" | "T";
  added: number | null;
  deleted: number | null;
  tests?: { added: number; removed: number; skipped: number };
};
