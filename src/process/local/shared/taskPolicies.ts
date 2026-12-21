// Crew's stand-in for the policy types the ported messages read from upstream
// `src/shared/taskPolicies.ts`, which upstream derives from zod schemas.

type PolicySource = "task" | "project";

/** The standing direction, and its item, a task's merging by itself was set from. */
export type StartDirection = { id: string; revision: number; item?: string };

export type EffectiveTaskPolicies = {
  delivery: { value: "direct-pr" | "queue-pr" | "local-only"; source: PolicySource };
  autonomy: { value: boolean; source: PolicySource; direction?: StartDirection };
  rigor: {
    value: "quick" | "standard" | "reviewed";
    source: PolicySource;
    requested: "quick" | "standard" | "reviewed";
  };
  revision: number;
};
