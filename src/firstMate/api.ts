// What Crew's backend answers about the workspace's First Mate (the manifest's `api`): the one above the groups, which
// takes what the Owner writes to the Group Leader of the right group or talks it over with them, and shows how all groups
// stand. Types and names only, so any side may read it. A Group Leader is the leader here.

import type { ProjectIcon } from "pomade-kit/protocol";

import type { SessionFile, SessionFilePartRequest, SessionPicture } from "../engine/sessionApi.ts";
import type { ModelPick } from "../tasks/models.ts";
import type { Release } from "./whatsNew.ts";

export const FIRST_MATE_METHODS = {
  /** No parameters → `FirstMateAnswer`. */
  read: "firstMate.read",
  /** `SendRequest` → `SendAnswer`: the Owner's message, for whichever groups it is meant, or in a conversation. */
  send: "firstMate.send",
  /** `FilePartRequest` → null: a part of a file that is to go with the Owner's next message. */
  filePart: "firstMate.filePart",
  /** `OneRequest` → `FileAnswer`: a file of the Owner's, for showing. */
  file: "firstMate.file",
  /** No parameters → `FilesAnswer`: what lies in the folder of the Owner's files. */
  files: "firstMate.files",
  /** `DeleteFileRequest` → `DoneAnswer`: the Owner takes a file out of that folder, for good. */
  deleteFile: "firstMate.deleteFile",
  /** `AddFilesRequest` → `DoneAnswer`: files in place of those that a request lacks; it goes on to its group. */
  addFiles: "firstMate.addFiles",
  /** `OneRequest` → `RequestAnswer`: a request whole. */
  request: "firstMate.request",
  /** `OneRequest` → `ConversationAnswer`: a conversation whole. */
  conversation: "firstMate.conversation",
  /** `FindRequest` → `FindAnswer`: requests and conversations by their number or by words in them. */
  find: "firstMate.find",
  /** `DraftRequest` → `DoneAnswer`: the First Mate is to write a request that follows from the conversation. */
  draft: "firstMate.draft",
  /** `SendDraftRequest` → `SendDraftAnswer`: the draft goes out as the Owner left it, once however often it is sent. */
  sendDraft: "firstMate.sendDraft",
  /** `DraftRequest` → `DoneAnswer`: the draft goes, sent nowhere. */
  dropDraft: "firstMate.dropDraft",
  /** `SwitchRequest` → `SwitchAnswer`: a request becomes a conversation, or a conversation a request; also the answer to which of the two a message is. */
  switch: "firstMate.switch",
  /** `PickRequest` → `PickAnswer`: the Owner names the group, also in place of the one that has it. */
  pick: "firstMate.pick",
  /** `CallBackRequest` → `CallBackAnswer`: the Owner takes a request back, however far it has got. */
  callBack: "firstMate.callBack",
  /** `AboutRequest` → `AboutAnswer`: what is written about a group or a project. */
  about: "firstMate.about",
  /** `SetAboutRequest` → `AboutAnswer`: the Owner's own sentence; an empty one takes it away. */
  setAbout: "firstMate.setAbout",
  /** `MateDocumentRequest` → `MateDocumentAnswer`: one of its two documents. */
  document: "firstMate.document",
  /** `WriteMateDocumentRequest` → `MateDocumentAnswer`: writes it over the version the writer has read. */
  writeDocument: "firstMate.writeDocument",
  /** No parameters → `MateSettings`. */
  settings: "firstMate.settings",
  /** `SetMateSettingsRequest` → `SetMateSettingsAnswer`: what is not named stays. */
  setSettings: "firstMate.setSettings",
  /** `LookedRequest` → null: the Owner has the group's screen in front, so what finished there is seen; without a group, the First Mate's own. */
  looked: "firstMate.looked",
  /** No parameters → `DoneAnswer`: the Owner has read what an update of Crew brought, and its card goes for good. */
  closeUpdate: "firstMate.closeUpdate",
} as const;

/** Published when anything of `FirstMateAnswer` may be another; the payload is `{}`. */
export const FIRST_MATE_CHANGED = "firstMate.changed";

/** The most characters of a sentence about a group or a project. */
export const ABOUT_MAX = 300;

/** The Owner's texts for it: on the workspace with its main folders, and on the Owner. Crew writes neither unless it is asked to. */
export const MATE_DOCUMENTS = ["WORKSPACE.md", "CAPTAIN.md"] as const;
export type MateDocument = (typeof MATE_DOCUMENTS)[number];

export type FirstMateAnswer = {
  /** Whether it takes messages. While it does not, all that is there is still told. */
  on: boolean;
  /** What keeps every session from its work, in a few words. */
  hindrance?: string;
  /** What of its own files could not be read, a sentence. */
  problem?: string;
  /** The number on its line: the groups that need the Owner, and one for each question of its own; none of these while it is off. One more for `update`, off too. */
  number: number;
  /** Crew was updated, and the Owner has not closed the card about it yet. */
  update?: CrewUpdate;
  /** In Pomade's order. */
  groups: GroupLine[];
  /** Messages that are neither a request nor a conversation yet, and a greeting with its reply until the next message. The newest first, as the two lists below. */
  sorting: SortingLine[];
  /** All that are open and the latest of the others; `find` has every one. */
  requests: RequestLine[];
  conversations: ConversationLine[];
  /** When the Owner last had the First Mate's own screen in front. */
  lookedAt: number;
};

/** `from`: the version the Owner was last told of, when it is known. `releases`: what came since, the newest first. */
export type CrewUpdate = { from?: string; to: string; releases: Release[] };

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

/** `number` is the one the Owner reads and writes: `R-12` for a request, `C-5` for a conversation. */
export type Ref = { id: string; number: number };

/**
 * A file the Owner sent, as it is kept. `kind` goes by its bytes and `type` is a picture's; `size` is in bytes. What came of one message
 * has the same file under the same id.
 */
export type MateFile = { id: string; name: string; kind: "picture" | "text" | "file"; type?: string; size: number };

export type SortingLine = {
  id: string;
  at: number;
  /** With `asks`, only the part that is unclear. */
  text: string;
  files?: MateFile[];
  /** `waits`: nobody could sort it yet. `asks`: the Owner says by `switch` whether it is a request or a conversation. `replied`: a greeting. */
  stage: "sorting" | "waits" | "asks" | "replied";
  /** Why it waits, or what is unclear. */
  why?: string;
  reply?: string;
};

export type RequestLine = Ref & {
  /** The id of the message it was in. */
  message?: string;
  at: number;
  /** Its first words; blank when the Owner sent only files. */
  words: string;
  files?: MateFile[];
  /** `needs-you`: it asks for its group, or a card of one of its tasks waits. */
  state: "on-its-way" | "in-work" | "needs-you" | "done" | "called-back";
  /** The group it is with; `name` as it was when it went there. */
  to?: { id: string; name: string };
  task?: { id: string; key: string };
  /** Why it has not reached the leader yet. */
  waits?: string;
  /** Which group is it for: those it is likely for, by id, and what is unclear. `gone`: the names of its files that are not there any more; it was on its way to the one group in `likely`. */
  asks?: { likely: string[]; why: string; gone?: string[] };
  /** The group is not done with it yet, or its sessions have to start first. `next`: the id of the group it goes to then. */
  callingBack?: { next?: string; becomes?: "conversation" };
  /** The conversation it was written in, and the one it was switched to. */
  from?: Ref;
  became?: Ref;
};
export type RequestWhole = Omit<RequestLine, "words"> & {
  /** The Owner's own, character for character. */
  words: string;
  /** The groups it went to, the oldest first. `said`: why the group sent it back. `left`: what calling it back could not undo, a sentence each. */
  way: { to: string; name: string; by: "first-mate" | "owner"; at: number; endedAt?: number; is: "with" | "sent-back" | "called-back"; said?: string; left?: string[] }[];
  /** What the First Mate asked the Owner about it. `answer`: the name of the group they chose, and their words if they wrote any; `files` are the names of those they added. */
  asked: { why: string; at: number; answer?: { at: number; to?: string; words?: string; files?: string[] } }[];
  /** `outcome`: how it ended, in the crew's words. */
  tasks: { id: string; key: string; title: string; groupId: string; status: "open" | "active" | "done" | "dropped"; outcome?: string }[];
};

export type ConversationLine = Ref & {
  /** The id of the message it began with. */
  message?: string;
  /** The First Mate's title; the first words until there is one. */
  title: string;
  /** Of the Owner's last message in it. */
  at: number;
  /** A reply is still looked for. */
  answering?: true;
  /** A draft waits to be sent. */
  draft?: true;
  /** Those that were written in it. */
  requests: Ref[];
  /** All that the Owner sent in it. */
  files?: MateFile[];
};
export type ConversationWhole = Omit<ConversationLine, "draft"> & {
  /** The oldest first. `changed`: the documents it changed, as the Owner asked. */
  messages: { id: string; at: number; text: string; files?: MateFile[]; reply?: string; changed?: MateDocument[] }[];
  /** `text` is empty when the First Mate could not write one; `groupId` is absent when it is not sure of the group. `files`: those that go along, all of the conversation. */
  draft?: { id: string; text: string; groupId?: string; files?: MateFile[] };
  /** A draft the Owner asked for by `draft` is still being written. */
  drafting?: true;
};

export type OneRequest = { id: string };
export type RequestAnswer = { status: "ok"; request: RequestWhole } | { status: "missing" };
export type ConversationAnswer = { status: "ok"; conversation: ConversationWhole } | { status: "missing" };
/** Blank: the latest. */
export type FindRequest = { text: string };
export type FindAnswer = { requests: RequestLine[]; conversations: ConversationLine[] };

export type DoneAnswer = { status: "done" } | { status: "refused"; reason: string };
export type DraftRequest = { conversation: string };
/** `draft`: the id of the draft the Owner had in front. `files`: the ids of those that go along; without it all do. */
export type SendDraftRequest = { conversation: string; draft: string; text: string; groupId: string; files?: string[] };
/** `request`: its id. */
export type SendDraftAnswer = { status: "done"; request: string } | /** Pomade has no such top-level group. */ { status: "missing" } | { status: "refused"; reason: string };

export type SwitchTo = "request" | "conversation";
/** `id`: of a request, of a conversation, or of a message in `sorting`. A request is called back first; `stopWork` is as in `CallBackRequest`. */
export type SwitchRequest = { id: string; to: SwitchTo; stopWork?: boolean };
/** `id`: of what it is now. `left` is as in `CallBackAnswer`, and so is `calling-back`: the conversation begins once the group is done with it. */
export type SwitchAnswer = { status: "done"; id: string; left?: string[] } | { status: "calling-back" } | StopsWork | { status: "refused"; reason: string };

export type AboutRequest = { groupId: string } | { projectId: string };
export type SetAboutRequest = AboutRequest & { text: string };
export type AboutAnswer = { status: "ok"; about: About | null } | /** Pomade has no such top-level group or project. */ { status: "missing" } | { status: "refused"; reason: string };
export type LookedRequest = { groupId?: string };

export type MateDocumentRequest = { name: MateDocument };
/** `version` is that of the text the writer has read; null when there was no document. */
export type WriteMateDocumentRequest = { name: MateDocument; text: string; version: string | null };
/** `path` is relative to the workspace; `text` and `version` are null while there is no document. `changed`: nothing was written, the document is not the one the writer has read. */
export type MateDocumentAnswer = { status: "ok" | "changed"; path: string; text: string | null; version: string | null };

export type MateSettings = {
  /** Whether it takes messages; what it took before goes on to its end without it. */
  on: boolean;
  model: ModelPick;
  /** What its last run since the start of Crew was made with: another model when the account does not have the chosen one, or used it up. */
  ran: ModelPick | null;
  /** Whether it reads the workspace's `CLAUDE.md` with what that imports. */
  instructions: boolean;
};
/** All of it holds at once. `model`: null is the one it starts with. */
export type SetMateSettingsRequest = { on?: boolean; model?: ModelPick | null; instructions?: boolean };
export type SetMateSettingsAnswer = { status: "ok"; settings: MateSettings } | { status: "refused"; reason: string };

/** `files`: handed over before with `firstMate.filePart`; with some, `text` may be blank. */
export type SendRequest = { text: string; /** The id of the one it is written in; it is not sorted then. */ conversation?: string; files?: SessionFile[] };
/** As for a session (`sessions.file`), by the same limits. */
export type FilePartRequest = Pick<SessionFilePartRequest, "id" | "at" | "data">;
/** `path`: that of the copy, relative to the workspace. `picture`: only of a picture. */
export type FileAnswer = { status: "ok"; file: MateFile; path: string; picture?: SessionPicture } | { status: "missing" };
/**
 * A file in the folder. `path` is relative to the workspace, `at` when it was written. `of`: what it was sent with, nothing for one that Crew does
 * not know; `isOpen`: that may still need it. `unsorted`: a message does that is neither a request nor a conversation yet.
 */
export type FolderFile = { name: string; path: string; size: number; at: number; of: (Ref & { kind: "request" | "conversation"; isOpen: boolean })[]; unsorted?: true };
/** The newest first. `problem`: why the folder can't be read, a sentence. */
export type FilesAnswer = { files: FolderFile[]; problem?: string };
/** `name`: as `FolderFile` has it. */
export type DeleteFileRequest = { name: string };
/** `files`: handed over before with `firstMate.filePart`. */
export type AddFilesRequest = { request: string; files: SessionFile[] };
/** `message`: its id in `sorting`, then in the lines of what it became; or among the conversation's messages. */
export type SendAnswer = { status: "done"; message: string } | { status: "refused"; reason: string };
/**
 * `request`: the id of a request, or of a whole message that nobody could sort yet. One that a group has is called back from it first.
 * `stopWork` is as in `CallBackRequest`.
 */
export type PickRequest = { request: string; groupId: string; stopWork?: boolean };
/** `left`: what calling it back could not undo. */
export type PickAnswer = { status: "done"; left?: string[] } | StopsWork | /** Pomade has no such top-level group. */ { status: "missing" } | { status: "refused"; reason: string };

/** Nothing was done: these tasks were begun for the request and would be closed, their changes kept. Asked again with `stopWork: true` it goes on. */
export type StopsWork = { status: "asks"; tasks: { id: string; key: string; title: string }[] };
export type CallBackRequest = { request: string; /** The Owner knows that its tasks are closed. */ stopWork?: boolean };
/** `calling-back`: it is, but the group is not done with it yet; `callingBack` goes from its line then, and `left` is there. */
export type CallBackAnswer = { status: "called-back"; left: string[] } | { status: "calling-back" } | StopsWork | { status: "refused"; reason: string };
