// Crew's stand-in for the types of upstream `src/shared/recovery.ts`, which upstream derives from zod
// schemas.

import type { HoldKind } from "../../ported/shared/holds.ts";

export type WorkWait = {
  owner?: string;
  end?: string;
  observation: string;
  cheapestWay: string;
  outside?: boolean;
};

export type RecoveryWay = {
  action: string;
  approach?: "workaround" | "pass-hold" | "stronger-model";
  hold: HoldKind;
  evidence: string;
  nextFact: string;
};

export type KeptRecoveryWay = Omit<RecoveryWay, "approach" | "hold"> & { approach?: string; hold: string };
