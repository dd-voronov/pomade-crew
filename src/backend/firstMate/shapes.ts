// What the First Mate keeps (`record.ts`), and what follows from it. A message is kept until it is sorted; then it is
// requests, each on its way from group to group, or a conversation with the First Mate itself.

import type { EngineRequest } from "../../engine/contract.ts";
import type { MateDocument, MateFile, Ref, SortingLine } from "../../firstMate/api.ts";

export type Message = {
  id: string;
  at: number;
  text: string;
  /** Every part of the message has all of them, here and in what comes of it. */
  files?: MateFile[];
  /** With `asks`, `text` is the part nobody could tell a request from a conversation by. */
  stage: SortingLine["stage"];
  /** Why it waits, or what is unclear. */
  why?: string;
  /** To a greeting. */
  reply?: string;
};

export type LegTask = EngineRequest["tasks"][number] & {
  /** How it ended, in the crew's words, "" without any; absent while it is open or was not read yet. The group's board forgets it. */
  outcome?: string;
};

export type GroupName = { id: string; name: string };

/** One group a request went to. */
export type Leg = {
  group: string;
  /** As it was then: a group may be gone. */
  groupName: string;
  /** Who chose the group. */
  by: "first-mate" | "owner";
  /** The id of the message in that group's engine. */
  askId: string;
  at: number;
  state: "sending" | "there" | "taken" | "back" | "calling-back" | "called-back";
  /** How far the leader's turn with it is, by its engine. */
  turn?: EngineRequest["state"];
  tasks?: LegTask[];
  /** The ids of the open cards its leader put up for it, as they were read last; absent until there was one. */
  cards?: string[];
  /** Why the group sent it back. */
  reason?: string;
  /** When it came back, was called back, or its group was done with it. */
  endedAt?: number;
  /** With `calling-back`: the Owner knows that the tasks it began are closed. */
  stopWork?: boolean;
  /** With `calling-back`: it was `sending` until then, so its engine need not have it. */
  unsent?: boolean;
  /** With `calling-back`: what the Owner makes of it once this leg has ended, and when they said so. Without a group it becomes a conversation. */
  next?: { to?: GroupName; at: number };
  /** What calling back could not undo. */
  left?: string[];
};

/** Files whose copies were gone when the request was to go to this group. */
export type Gone = { names: string[]; to: GroupName };
/** What the Owner is asked about a request: the groups it is likely for, and what is unclear or, with `gone`, missing. */
type Asks = { likely: string[]; why: string; gone?: Gone };
/** Such a question is open until it is `over`. `words`: what they wrote, sent along under the request's. `files`: the names of those they added. */
export type Asked = Asks & { at: number; over?: { at: number; words?: string; to?: string; files?: string[] } };

export type Request = {
  id: string;
  number: number;
  /** When the Owner wrote or sent it. */
  at: number;
  /** The message it was in. */
  message?: string;
  /** Blank when the Owner sent only files. */
  words: string;
  files?: MateFile[];
  /** The oldest first. */
  legs: Leg[];
  asked: Asked[];
  /** When the Owner called it back while it was with no group. */
  calledBack?: number;
  /** The conversation it was written in, and the draft it was: sent twice, it is one request. */
  from?: Ref;
  draft?: string;
  /** The conversation it was switched to. */
  became?: Ref;
};

/** What the Owner wrote in a conversation. Without a `reply` the First Mate still has to find one. */
export type Talk = {
  id: string;
  at: number;
  text: string;
  files?: MateFile[];
  /** The documents the Owner asks it to change, as the sorting found; without any, the reply may still find that they do. */
  changes?: MateDocument[];
  reply?: string;
  changed?: MateDocument[];
};
/** A request the First Mate wrote for the Owner, who sends it or not. An empty one is theirs to write. */
export type Draft = { id: string; text: string; group?: string };
export type Conversation = {
  id: string;
  number: number;
  /** The message it began with. */
  message?: string;
  title?: string;
  /** The oldest first; never none. */
  talks: Talk[];
  draft?: Draft;
  /** The Owner asked for a draft without a word. */
  wantsDraft?: true;
};

/** Where a request goes: to one group, or to the Owner with a question. */
export type Goes = { to: GroupName; by: Leg["by"] } | { asks: Asks };
/** What became of a message, saved in one write. */
export type SortedMessage = {
  requests: { words: string; goes: Goes }[];
  answers: { request: string; to: GroupName; added: string }[];
  /** This part begins a conversation. */
  talk?: { words: string; changes: MateDocument[] };
  /** The Owner says which of the two this part is. */
  unsure?: { words: string; why: string };
  /** To a greeting. */
  reply?: string;
  costUsd: number;
};
/** The First Mate's own answer in a conversation. */
export type Answered = { reply: string; changed: MateDocument[]; title?: string; draft?: Omit<Draft, "id">; costUsd: number };

export const questionOf = ({ asked }: Pick<Request, "asked">): Asked | undefined => asked.find(({ over }) => !over);

/** `looking`: a group is looked for, by the First Mate. */
export type RequestStage = "looking" | "asks" | "sent" | "taken" | "called-back";
export function stageOf(request: Pick<Request, "asked" | "legs" | "calledBack">): RequestStage {
  if (request.calledBack !== undefined) return "called-back";
  if (questionOf(request)) return "asks";
  switch (request.legs.at(-1)?.state) {
    case "sending":
    case "there":
      return "sent";
    case "taken":
      return "taken";
    case "calling-back":
    case "called-back":
      return "called-back";
    case "back":
    case undefined:
      return "looking";
  }
}

export const isOpenTask = ({ status }: Pick<LegTask, "status">): boolean => status === "open" || status === "active";
/** Its group has nothing more to do for it. */
export const isDone = ({ state, turn, tasks = [] }: Leg): boolean => state === "taken" && !tasks.some(isOpenTask) && (turn === "ended" || (turn === "failed" && tasks.length > 0));

/** Nothing of it is under way, asked or being called back any more. */
export function isOver(request: Request): boolean {
  if (request.legs.some(({ state }) => state === "calling-back")) return false;
  const [stage, last] = [stageOf(request), request.legs.at(-1)];
  return stage === "called-back" || (stage === "taken" && last !== undefined && (isDone(last) || last.turn === "failed"));
}

/** The leg by which a group has it, or is giving it back. */
export const legWith = (request: Request): Leg | undefined => (questionOf(request) || request.calledBack !== undefined ? undefined : request.legs.slice(-1).find(({ state }) => state !== "back" && state !== "called-back"));

/** What a group is sent: the Owner's words, and under them what they answered. */
export const sentText = ({ words, asked }: Pick<Request, "words" | "asked">): string => [words, ...asked.flatMap(({ over }) => over?.words ?? [])].filter((text) => text.trim() !== "").join("\n\n");

/** Files whose copies are gone can have been all there was of a request. */
export const isNothing = ({ files = [], ...request }: Pick<Request, "words" | "asked" | "files">): boolean => files.length === 0 && sentText(request) === "";

/** What the Owner reads about them. `isAll`: nothing else was in the request. */
export const goneWords = (names: readonly string[], group: string, isAll: boolean): string => `${names.join(", ")} ${names.length === 1 ? "is" : "are"} gone, so nothing went to ${group} yet.${isAll ? " Nothing else was in this request." : ""}`;

/** All that the Owner sent in a conversation, the oldest first. */
export const filesIn = ({ talks }: Pick<Conversation, "talks">): MateFile[] => talks.flatMap(({ files = [] }) => files);

export const isUnanswered = ({ reply }: Talk): boolean => reply === undefined;
export const refOf = ({ id, number }: Ref): Ref => ({ id, number });
