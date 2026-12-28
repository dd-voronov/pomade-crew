// What Crew's backend answers about the workspace's First Mate (the manifest's `api`): the one above the groups, which
// takes what the Owner writes to the first mate of the right group, and shows how all groups stand. Types and names
// only, so any side may read it. The first mate of one group is its leader here.

import type { ProjectIcon } from "pomade-kit/protocol";

export const FIRST_MATE_METHODS = {
  /** No parameters → `FirstMateAnswer`. */
  read: "firstMate.read",
  /** `SendRequest` → `SendAnswer`: the Owner's message, for whichever groups it is meant. */
  send: "firstMate.send",
  /** `PickRequest` → `PickAnswer`: the Owner names the group. */
  pick: "firstMate.pick",
  /** `AboutRequest` → `AboutAnswer`: what is written about a group or a project. */
  about: "firstMate.about",
  /** `SetAboutRequest` → `AboutAnswer`: the Owner's own sentence; an empty one takes it away. */
  setAbout: "firstMate.setAbout",
  /** `LookedRequest` → null: the Owner has the group's screen in front, so what finished there is seen. */
  looked: "firstMate.looked",
} as const;

/** Published when anything of `FirstMateAnswer` may be another; the payload is `{}`. */
export const FIRST_MATE_CHANGED = "firstMate.changed";

/** The most characters of a sentence about a group or a project. */
export const ABOUT_MAX = 300;

export type FirstMateAnswer = {
  /** Whether it takes messages. */
  on: boolean;
  /** What keeps every session from its work, in a few words. */
  hindrance?: string;
  /** What of its own files could not be read, a sentence. */
  problem?: string;
  /** The number on its line: the groups that need the Owner, and one for each request it asks about. */
  number: number;
  /** In Pomade's order. */
  groups: GroupLine[];
  /** Those that are open, and those of the last 24 hours; the newest last. */
  messages: MessageLine[];
};

/** `own`: the Owner's sentence in Crew's file. `group-document`: the first lines of the group's `GROUP.md`. */
export type About = { text: string; from: "own" | "group-document" };

export type GroupLine = {
  id: string;
  name: string;
  icon: ProjectIcon | null;
  /** Null when only the name says what the group is for. */
  about: About | null;
  projects: { id: string; name: string; icon: ProjectIcon | null; about: string | null }[];
  engine: "starting" | "running" | "failed";
  /** Why the engine failed. */
  reason?: string;
  /** Its leader is in a conversation. */
  leader: boolean;
  /** Those that wait on the Owner, the oldest first, without the cards about the account. */
  cards: { id: string; kind: "decision" | "merge" | "note"; title: string; /** Null for the leader's own. */ projectId: string | null; when: number }[];
  /** What goes on without the Owner, in the order it started. A team lead stands for its whole crew. `projectId` is empty for work in no project. */
  working: { task: string; key: string; title: string; projectId: string; now?: string; lead?: true }[];
  /** What closed as done since the Owner last had the group's screen in front, the newest first. */
  finished: { task: string; key: string; title: string; at: number }[];
};

export type MessageLine = {
  id: string;
  at: number;
  text: string;
  /** `waits`: nobody could sort it yet; `why` says so. */
  stage: "sorting" | "sorted" | "waits";
  why?: string;
  /** What it answered itself: this part went to no group. */
  reply?: string;
  requests: RequestLine[];
};

export type RequestLine = {
  id: string;
  /** The Owner's own, character for character. */
  words: string;
  at: number;
  /** `looking`: a group sent it back, and the next one is looked for. */
  state: "looking" | "asks" | "sent" | "taken" | "called-back";
  /** The id of the group it is with. */
  to?: string;
  task?: { id: string; key: string };
  /** Why it has not reached the leader yet. */
  waits?: string;
  /** With `asks`: the groups it is likely for, by id, and what is unclear. */
  likely?: string[];
  askedWhy?: string;
  /** The groups that sent it back, the oldest first; `name` as it was then. */
  tried: { to: string; name: string; at: number; said: string }[];
  /** With `called-back`: what could not be undone. */
  left?: string[];
};

export type AboutRequest = { groupId: string } | { projectId: string };
export type SetAboutRequest = AboutRequest & { text: string };
export type AboutAnswer = { status: "ok"; about: About | null } | /** Pomade has no such top-level group or project. */ { status: "missing" } | { status: "refused"; reason: string };
export type LookedRequest = { groupId: string };

export type SendRequest = { text: string };
/** `message`: its id in `FirstMateAnswer`. */
export type SendAnswer = { status: "done"; message: string } | { status: "refused"; reason: string };
/** `request`: the id of a request that asks or is looked for, or of a whole message that nobody could sort yet. */
export type PickRequest = { request: string; groupId: string };
export type PickAnswer = { status: "done" } | /** Pomade has no such top-level group. */ { status: "missing" } | { status: "refused"; reason: string };
