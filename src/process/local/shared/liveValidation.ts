// Crew's stand-in for upstream `src/shared/liveValidation.ts`. The ported report tool reads only
// the type of its validation facts, whose shape is the careful-change skill's validation-shape.json,
// not this schema's; the ported report wakes read a proof awaiting its reader. The schema and its
// checks are mechanism.

export type LiveValidationInput = Readonly<Record<string, unknown>>;

export type ProofAwaitingReader = { run: number; head: string };
