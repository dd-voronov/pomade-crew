import type { EffectiveTaskPolicies } from "../../../local/shared/taskPolicies.ts";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 460
  currentPoliciesLine: ({ policies }: { policies: EffectiveTaskPolicies }) =>
        `Current task policies: ${JSON.stringify(policies)}. Read current policies before pushing or merging; later policy notices supersede this brief, not the scope.`,
  // upstream line 596
  savedRemoteLine: () =>
          "This task's branch has its own saved Git remote. Use git fetch and git push without a remote argument. Its branch.<branch>.remote setting names the saved remote; use that remote's default-branch tracking ref when bringing this branch up to date. Origin belongs to the project folder and may change.",
  // upstream line 880
  changeKindWords: ({ delivery }: { delivery: { prNumber?: number } | undefined }) =>
              delivery?.prNumber !== undefined ? "pull request" : "branch",
};
