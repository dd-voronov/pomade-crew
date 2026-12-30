// What Crew's backend answers about the sessions of its own agents, for the session view (the manifest's `api`): the
// lines of a crewmate's or a Group Leader's session, what it writes now, and the Owner's words to it.
// Types, names and numbers only, so any side may read it.

import type { StartingAgent } from "../tasks/onScreen.ts";

export const SESSION_METHODS = {
  /** `SessionFindRequest` → `SessionFound`: whose a Claude session is. */
  find: "sessions.find",
  /** `SessionReadRequest` → `SessionAnswer`: the session's lines, or what moved since the ones the caller holds, and where its agent stands. */
  read: "sessions.read",
  /** `SessionEarlierRequest` → `SessionEarlier`: the lines before those the caller holds, as many as go in one answer. */
  earlier: "sessions.earlier",
  /** `SessionKey` → `InsideAnswer`: what its agent was given and holds. Starts no turn. */
  inside: "sessions.inside",
  /** `SessionPartRequest` → `SessionResult | null`: what a call answered, whole. */
  result: "sessions.result",
  /** `SessionPartRequest` → `SessionPicture | null`: a picture a call answered with, or one the Owner sent. */
  picture: "sessions.picture",
  /** `SessionFilePartRequest` → null: a part of a file that is to go with the Owner's next words. */
  file: "sessions.file",
  /** `SessionSendRequest` → `SessionSend`: the Owner's words straight to the agent. */
  send: "sessions.send",
  /** `SessionCancelRequest` → `SessionCancel`: the Group Leader never gets a message of the Owner's that it has not heard. */
  cancel: "sessions.cancel",
  /** `SessionKey` → `SessionSend`: ends the turn that runs. */
  interrupt: "sessions.interrupt",
} as const;

/** Published when a session someone reads may say something new; `SessionKey` is the payload. At most four a second for each. */
export const SESSION_CHANGED = "session.changed";

/** The lane of a group's leader; any other is a task's id. */
export const MATE_LANE = "firstmate";

/** `past`: the id of a Group Leader's conversation that ended; without it, the present one. */
export type SessionKey = { groupId: string; lane: string; past?: string };

/** The route of a session in Crew's tab, before its group, its lane and the id of a conversation that ended: `session/<group>/<lane>[/<past>]`. */
export const SESSION_ROUTE_START = "session/";

/**
 * The route of whoever's session has this Claude id, for one who knows no more of it, as Pomade does: `session-of/<id>`.
 * The page puts the session's own tab in its place.
 */
export const SESSION_OF_ROUTE_START = "session-of/";

export type SessionFindRequest = { session: string };
export type SessionFound =
  /** Also for an earlier session of a crewmate's, which is read with its later ones. `title`: the task's, or the group's for a Group Leader. */
  | { status: "ok"; key: SessionKey; title: string; project: { id: string; name: string } | null }
  /** No engine that runs knows it, and others still start. */
  | { status: "starting" }
  | { status: "missing" };

/** `held`: the revision of the lines the caller has. */
export type SessionReadRequest = SessionKey & { held?: string };
/** `before`: the place of the first line the caller has. */
export type SessionEarlierRequest = SessionKey & { before: number };
export type SessionPartRequest = SessionKey & { ref: string };
/** The parts of a file come in order. `at`: the bytes before this one; `data` is base64. Kept until its words come, a few minutes at most. */
export type SessionFilePartRequest = SessionKey & { id: string; at: number; data: string };
/** `id`: that of the parts sent before. */
export type SessionFile = { id: string; name: string };
/** What one message takes of files together, and what of a file goes in one part, in bytes. */
export const FILE_BYTES = 25 * 1024 * 1024;
export const FILE_PART_BYTES = 3 * 1024 * 1024;
/** The longest words an agent is told at once, in characters. */
export const WORDS_MAX = 4000;
export type SessionSendRequest = SessionKey & { text: string; files?: SessionFile[] };
/** `reason`: a sentence for the Owner. */
export type SessionSend = { status: "done" } | { status: "refused"; reason: string };

/** `id`: a line's `cancel`. */
export type SessionCancelRequest = SessionKey & { id: string };
/** `text`: the Owner's words in it, blank when it was cancelled before. `heard`: the Group Leader has it, and nothing changed. */
export type SessionCancel = { status: "cancelled"; text: string } | { status: "heard" };

export type SessionSender = "owner" | "mate" | "app";
export type SessionResult = { text: string; /** Characters after `text` that were left out. */ cut: number };
export type SessionPicture = { type: string; /** Base64. */ data: string };

type Line = { id: string; at: number };
export type DiffRow = { kind: "context" | "removed" | "added" | "gap"; text: string };
export type PlanState = "done" | "current" | "next" | "skipped";
export type ToolLine = Line & {
  kind: "tool";
  name: string;
  /** What it is about, in a line: a path in the working copy, a command, a page. */
  target: string;
  /** The line the agent wrote to say what it does. */
  reading: string;
  /** Null while it has not answered. `preview` is the first line; the whole is `sessions.result` by `ref`. */
  result: { ref: string; lines: number; preview: string; error: boolean; pictures: { ref: string }[] } | null;
  /** `more`: rows that were left out. */
  diff?: { added: number; removed: number; rows: DiffRow[]; more: number };
};
export type SentLine = Line & {
  kind: "sent";
  from: SessionSender;
  text: string;
  /** Not in the agent's session yet. `never`: its task closed before. */
  waits?: "queued" | "never";
  /** By this id it can be cancelled. */
  cancel?: string;
  pictures?: { ref: string; name: string }[];
  files?: { name: string; bytes: number }[];
};
export type SessionLine =
  | (Line & { kind: "brief" | "said"; text: string })
  | ToolLine
  | SentLine
  | (Line & { kind: "plan"; text: string; items: { label: string; state: PlanState }[] })
  | (Line & { kind: "report"; summary: string; text: string })
  /** `named`: the id its author gave it, if any; which of the answer's `cards` it is says `cardOf`. */
  | (Line & { kind: "card"; title: string; named: string | null })
  | (Line & { kind: "change"; title: string })
  | (Line & { kind: "stopped"; by: SessionSender })
  | (Line & { kind: "compacted" })
  | (Line & { kind: "failed"; text: string });

/** A line's place counts from the session's first line, 0, whatever of it an answer holds. */
export type SessionLines = {
  /** The revision whose lines before `from` stay; null when `lines` stand alone. */
  base: string | null;
  from: number;
  lines: SessionLine[];
  /** The place of the first line that can be read. Those before it are only counted. */
  oldest: number;
  revision: string;
};
export type SessionEarlier = Pick<SessionLines, "from" | "lines" | "oldest">;

/** `closed`: it is read, and not written to. `paused`: the Owner holds its browser. */
export type SessionStanding = "working" | "waiting" | "paused" | "idle" | "closed";
/** A card the agent put up. `ending`: how it closed, absent while it is open. */
export type SessionCard = { id: string; title: string; ending?: string };
/** The pull request the work is offered in. */
export type SessionChange = { label: string; url: string | null; checks: { state: "ok" | "failed" | "running"; words: string } | null };

/** Of the agent, for the line under the box; what is not known is null or absent. */
export type SessionStatus = {
  /** In tokens, as Inside has it: `max` is the most the context holds. Null: never counted. */
  context: { total: number; max: number } | null;
  /** The model's full id. */
  model: string | null;
  effort: string | null;
  /** An estimate. */
  costUsd: number | null;
  started?: StartingAgent;
  /** The Claude id of a Group Leader's session: only the Agents app knows its cost and its effort. */
  session?: string;
};

export type SessionAnswer =
  | {
      status: "ok";
      /** The task's title; empty for a Group Leader. */
      title: string;
      /** Its project in Pomade, when that is known. */
      project: { id: string; name: string } | null;
      standing: SessionStanding;
      /** When the turn that runs began. */
      since: number | null;
      /** What the agent writes now, as far as its session does not hold it. */
      live: string;
      /** The card its agent waits at. */
      waitingCard: string | null;
      /** The newest first. */
      cards: SessionCard[];
      change: SessionChange | null;
      agent: SessionStatus;
      /** Null: those the caller holds stand. `unread`: the session's file could not be read. */
      lines: SessionLines | "unread" | null;
    }
  /** No such task, conversation or group's engine. */
  | { status: "missing" };
