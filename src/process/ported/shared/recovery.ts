import { HOLDS, type HoldKind } from "./holds";

import type { WorkWait as CrewWorkWait } from "../../local/shared/recovery.ts";
export type WorkWait = CrewWorkWait;

export const RECOVERY_APPROACHES = ["workaround", "pass-hold", "stronger-model"] as const;
export type RecoveryApproach = (typeof RECOVERY_APPROACHES)[number];

import type { RecoveryWay as CrewRecoveryWay } from "../../local/shared/recovery.ts";
export type RecoveryWay = CrewRecoveryWay;

import type { KeptRecoveryWay as CrewKeptRecoveryWay } from "../../local/shared/recovery.ts";
export type KeptRecoveryWay = CrewKeptRecoveryWay;

/** This labels a proposed move, never permission to execute or bypass a hold. */
export function recoveryWay(way: KeptRecoveryWay) {
  return { ...way, ...recoveryConsent(way.hold, way.approach) };
}

export function recoveryConsent<Hold extends string, Approach extends string>(
  hold: Hold,
  approach?: Approach,
) {
  const basis = Object.hasOwn(HOLDS, hold) ? HOLDS[hold as string as HoldKind].restsOn : undefined;
  const way: Approach | "pass-hold" = approach ?? "pass-hold";
  // A sign-in is an outside fact, but only the captain can supply it.
  return {
    hold,
    basis,
    approach: way,
    needsConsent:
      way !== "workaround" || basis === undefined || basis === "consent" || hold === "sign-in",
  };
}


export type StallFact = {
  kind: "wait-without-owner" | "wait-without-end" | "repeated-wait";
  observation: string;
  cheapestWay?: string;
};

