// Crew's stand-in for the required action type a reviewer's brief reads from upstream
// `src/shared/requiredActions.ts`, which upstream derives from a zod schema. The brief only
// serves each step as JSON, so its fields are not typed here.

export type RequiredAction = Readonly<Record<string, unknown>>;
