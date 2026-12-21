
export const RECOVERY_APPROACHES = ["workaround", "pass-hold", "stronger-model"] as const;
export type RecoveryApproach = (typeof RECOVERY_APPROACHES)[number];

