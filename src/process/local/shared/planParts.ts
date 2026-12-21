// Crew's stand-in for upstream `src/shared/planParts.ts`. The ported update_task reads only the type
// of a plan's change, which its parameter's description names; the parsing is mechanism.

export type PlanChange = Readonly<Record<string, unknown>>;
