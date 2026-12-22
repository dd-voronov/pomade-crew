// What Crew's backend answers about the first mates of groups (the manifest's `api`): the names and shapes its screen
// shares with it. Types and names only, so any side may read it.

export const MATE_METHODS = {
  /** `MateRequest` → `MateAnswer`: what the first mate does now, and the last exchange with it. */
  read: "mates.read",
  /** `MateSendRequest` → `MateSend`: the Owner's message, kept and on its way. */
  send: "mates.send",
} as const;

/** Published when a first mate's session, its state or the exchange with it may have changed; the payload is `{}`. */
export const MATES_CHANGED = "mates.changed";

export type MateRequest = { groupId: string };
export type MateSendRequest = MateRequest & { text: string };

/** `waits`: why the message has not reached the first mate, a sentence for the Owner. */
export type MateLine = { who: "you" | "mate"; text: string; waits?: string };
export type MateAnswer = {
  /** In a few words. */
  doing: string;
  /** The tab its session is open in, if any. */
  tabId?: string;
  /** The last lines with the Owner, the oldest first. */
  exchange: MateLine[];
};
export type MateSend = { status: "done" } | { status: "refused"; reason: string };
