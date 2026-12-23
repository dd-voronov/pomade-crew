import type { CutOff } from "@shared/authFailure";
import type { ClaudeRateLimit } from "../claude/claudeEvents";
import type { HomeQuota } from "../quota/homeQuota";

/** What a session here was told of its account: a reading of one of its limits, or that it is cut off. */
export type AccountLimit =
  | { accountId: string; reading: ClaudeRateLimit }
  | { accountId: string; cutOff: CutOff };

/**
 * The host's hand in an account several cores share, each with a store of
 * its own. What one core's sessions hear of its limits the host passes to
 * the others, and it shows the account's state itself, so no core raises
 * the cards that speak of the account and of no work: the one to sign in
 * again and the one to keep going on credits.
 */
export type HostAccount = {
  heard: (limit: AccountLimit) => void;
  /** Hands over the way to tell this core what another one heard; it is not told back. */
  attach: (hear: (limit: AccountLimit) => void) => void;
};

type Recorders = Pick<HomeQuota, "recordClaudeRateLimit" | "noteCutOff">;

/** The two recorders as the core's sessions reach them, with the host hearing each word. */
export function sharedWithHost(quota: Recorders, host: HostAccount | undefined): Recorders {
  if (!host) return quota;
  host.attach((limit) => {
    if ("reading" in limit) quota.recordClaudeRateLimit(limit.accountId, limit.reading);
    else quota.noteCutOff(limit.accountId, limit.cutOff);
  });
  return {
    recordClaudeRateLimit: (accountId, reading) => {
      quota.recordClaudeRateLimit(accountId, reading);
      host.heard({ accountId, reading });
    },
    noteCutOff: (accountId, cutOff) => {
      quota.noteCutOff(accountId, cutOff);
      host.heard({ accountId, cutOff });
    },
  };
}
