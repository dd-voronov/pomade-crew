// What Crew's backend answers about the first mates of groups (the manifest's `api`): the names and shapes its screen
// shares with it. Types and names only, so any side may read it.

import type { Caller } from "../cards/api.ts";

export const MATE_METHODS = {
  /** `MateRequest` → `MateAnswer`: what the first mate does now, and the last exchange with it. */
  read: "mates.read",
  /** `MateSendRequest` → `MateSend`: the Owner's message, kept and on its way. */
  send: "mates.send",
  /** `MateRequest` → `MateSend`: the conversation there is ends and is put away; the next message begins another, which knows nothing of it. */
  fresh: "mates.fresh",
  /** `MateRequest` → `PastConversations`. */
  past: "mates.past",
  /** `FoldRequest` → `FoldAnswer`: a conversation folds, asked by `pomade-crew-fold` in its terminal. */
  fold: "mates.fold",
} as const;

/** Published when a first mate's session, its state or the exchange with it may have changed; the payload is `{}`. */
export const MATES_CHANGED = "mates.changed";

export type MateRequest = { groupId: string };
export type MateSendRequest = MateRequest & { text: string };

/**
 * `waits`: why the message has not reached the first mate, a sentence for the Owner. `queued`: the first mate has not heard
 * it yet and will by itself; until then it can be cancelled by the id `cancel` (`sessions.cancel`).
 */
export type MateLine = { who: "you" | "mate"; text: string; waits?: string; queued?: true; cancel?: string };
export type MateAnswer = {
  /** In a few words. */
  doing: string;
  /** Pomade quit in the middle of its turn, and it waits to be sent on. */
  cutOff?: true;
  /** It works in a session of Crew's own, which no tab has. */
  own?: true;
  /** The tab its session is open in, if any. */
  tabId?: string;
  /** The last lines with the Owner, the oldest first; every queued one is among them, at the end. */
  exchange: MateLine[];
};
export type MateSend = { status: "done" } | { status: "refused"; reason: string };

/**
 * `path` is a Markdown file, relative to the workspace. `about` is how the Owner began it. `session`: it was one of
 * Crew's own sessions, which is read as such by this id (`sessions.read`), and its `path` is empty.
 */
export type PastConversation = { path: string; session?: string; startedAt: number; endedAt: number; about: string };
/** The last ended first. */
export type PastConversations = { conversations: PastConversation[] };

/** Before a conversation folds, after it did, and once its summary is written. */
export type FoldMoment = "before" | "after" | "done";
export type FoldRequest = { caller: Caller; moment: FoldMoment };
/** What the folding conversation is given to read. Blank in a terminal that is no first mate's. */
export type FoldAnswer = { text: string };
