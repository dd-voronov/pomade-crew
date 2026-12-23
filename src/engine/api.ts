// What Crew's backend answers about its own sessions (the manifest's `api`), while the setting `sessions` is `own`.
// Types and names only, so any side may read it.

import type { EngineFacts, EngineLimit, WaitingLane } from "./contract.ts";

/** Whose sessions the crew works in: agents in Pomade's terminals, or the engine's own. */
export type Sessions = "terminals" | "own";

export const ENGINE_METHODS = {
  /** No parameters → `EngineStates`: the engine of each top-level group, in Pomade's order of the groups. */
  state: "engine.state",
  /**
   * `LanesParams` → null: sets going what waits. For a group or all it leaves out who the Owner paused or stopped by
   * itself, and who Crew stopped under twice; each of those has its own.
   */
  continue: "engine.continue",
  /** `LanesParams` → null: each crewmate ends its present step, and no turn starts until Continue or the Owner's own words. */
  pause: "engine.pause",
  /** `LanesParams` → null: the same, but turns are cut at once, with what they had running. */
  stop: "engine.stop",
  /** No parameters → `AccountState`. */
  account: "account.read",
  /** No parameters → `AccountState`, once there is a link to open or the sign-in ended without one. Also over a login that is there. */
  signIn: "account.signIn",
  /** `AccountCodeParams` → `AccountState`: the code the link's page showed. What came of it is told by the event. */
  code: "account.code",
  /** No parameters → `AccountState`: gives up the sign-in under way, or one that failed; the login there was stays. */
  cancel: "account.cancel",
  /** No parameters → `AccountState`. Takes the login out of `Agents/Crew-agent` and nothing else. */
  signOut: "account.signOut",
} as const;

/** The event that `account.read` answers differently. Says nothing of the account. */
export const ACCOUNT_CHANGED = "account.changed";

/** The one account of every group's crew. Holds an e-mail: no caller writes it to a file, a log or an event. */
export type AccountState = {
  /** `unknown`: Claude Code gave no answer, `problem` says why. */
  login: { status: "signed-out" } | { status: "unknown" } | { status: "signed-in"; email?: string; organization?: string; plan?: string };
  /** A sign-in is under way; `link` null until Claude Code gave it, `codeSent` once it has the code. */
  signingIn: { link: string | null; codeSent: boolean } | null;
  /** The login is there and Anthropic does not take it: only signing in again helps. */
  signInAgain: boolean;
  /** What the sessions of all groups were told, each limit once. Those whose reset has passed are gone. */
  limits: AccountLimitState[];
  /** How many crewmates are in mid-turn, which a sign-out ends at once. No event tells of a change of this alone. */
  crewmates: number;
  /** What went wrong last, a sentence for the Owner. */
  problem: string | null;
};
export type AccountLimitState = Pick<EngineLimit, "kind" | "about" | "refused" | "resetsAt" | "used">;
export type AccountCodeParams = { code: string };

export type EngineState = { groupId: string; name: string } & (
  | { status: "starting" }
  | ({ status: "running"; waiting: WaitingLane[] } & EngineFacts)
  | { status: "failed"; reason: string }
);
export type EngineStates = { engines: EngineState[] };
/** No group: every group. A lane, a task's id or `firstmate`, needs its group. */
export type LanesParams = { groupId?: string; lane?: string };
