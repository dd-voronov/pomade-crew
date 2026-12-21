// Crew's stand-in for the type a reviewer's brief facts name from upstream `src/shared/work.ts`
// (defined in `src/shared/workCopies.ts`), which upstream derives from a zod schema. The brief
// carries it without reading it, so its fields are not typed here.

export type SinceRead = Readonly<Record<string, unknown>>;
