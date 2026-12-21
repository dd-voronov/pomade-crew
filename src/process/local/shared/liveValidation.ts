// Crew's stand-in for upstream `src/shared/liveValidation.ts`. The ported report tool reads only
// the type of its validation facts, whose shape is the careful-change skill's validation-shape.json,
// not this schema's; the ported report wakes read a proof awaiting its reader; a reviewer's brief
// serves the record as JSON and names the revision of its latest run. The schema and its checks are
// mechanism.

export type LiveValidationInput = Readonly<Record<string, unknown>>;

export type ProofAwaitingReader = { run: number; head: string };

/** The live-validation record of a change, as a reviewer's brief serves it. */
export type LiveValidation = {
  stateRevision?: number;
  scenarioRevision: number;
  scenarios: readonly { id: string }[];
  plans: readonly { revision: number }[];
  runs: readonly { id: string; revision: number }[];
  reviews: readonly Readonly<Record<string, unknown>>[];
  permissions: readonly { request: { id: string } }[];
};

/** The revision its latest run proves, zero before any run. */
export const validationRevision = (state: LiveValidation | undefined): number =>
  state?.runs.at(-1)?.revision ?? 0;
