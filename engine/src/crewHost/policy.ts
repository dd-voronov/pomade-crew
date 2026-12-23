import { join } from "node:path";
import { createManagedPolicy, type ManagedPolicyOwner } from "@core/policy/managedPolicy";
import { POLICY_FILE } from "@core/policy/readPolicy";
import type { ManagedPolicyKey } from "@shared/managedPolicy";

/**
 * What Crew leaves out of the core, in the form an administrator would turn
 * it off: other computers and phones, shared cards, reports to an
 * organization, diagnostics, a person's own runbooks and instructions from
 * their home, and approval of each step.
 */
export const CREW_POLICY = {
  disableRemoteAccess: true,
  disableCardSharing: true,
  disableUsageConnection: true,
  disableDiagnostics: true,
  disablePersonalResources: true,
  allowedApprovalModes: ["full"],
} as const satisfies Partial<Record<ManagedPolicyKey, unknown>>;

/** The policy as a file that is there only for the core's reader; nothing of this computer is read. */
export function crewPolicy(dataDir: string): Promise<ManagedPolicyOwner> {
  const policyDir = join(dataDir, "policy");
  return createManagedPolicy({
    standIns: { policyDir },
    io: {
      readText: async (path) =>
        path === join(policyDir, POLICY_FILE) ? JSON.stringify(CREW_POLICY) : null,
      list: async () => null,
      run: async () => ({ code: -1, stdout: "" }),
      plutil: "",
      reg: "",
      powershell: "",
    },
  });
}
