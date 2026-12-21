// Crew's stand-in for the pressure types the ported notice wakes read from upstream
// `src/core/placed/resourcePressure.ts`; a notice serves them as data.

export type PressureTaskShare = {
  readonly key: string;
  readonly state?: "working" | "idle" | "waiting-in-line";
  readonly [field: string]: unknown;
};

export type PressureMachine = { readonly taskKeys: string[]; readonly [field: string]: unknown };

export type PressureLeftover = { id: string; taskId: string; key: string; report: unknown };
