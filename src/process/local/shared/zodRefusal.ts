// Crew's stand-in for upstream `src/shared/zodRefusal.ts`, which words what zod found wrong with a value.
// Crew checks a shape itself (`src/cards/callShape.ts`), so the words come with the error.

export const zodRefusal = (error: { message: string }, _at: { input: unknown; prefix: string }): string => error.message;
