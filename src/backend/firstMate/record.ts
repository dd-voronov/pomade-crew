// The First Mate's record: the Owner's messages, the requests they hold, and the way each request went from group to
// group. It is written whole before anything else happens, so a stop at any moment loses no message and sends none
// twice: a message without its answer is sorted again, and a leg that is `sending` is handed over again under the same
// `askId`, by which the group's engine knows a message it already has.
//
// The file stays on this Mac, in the engines' folder that git leaves out: a second Mac with it would send all again.

import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { MateDocument, MessageLine, RequestLine } from "../../firstMate/api.ts";
import { ENGINES_FOLDER } from "../engine/offWay.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

/** Beside the engines' folders, none of which has a name with a dot in front. */
const FOLDER = `${ENGINES_FOLDER}/.first-mate`;
const REQUESTS_FILE = `${FOLDER}/.pomade/requests.json`;
const FORMAT = 1;
const DAY_MS = 24 * 60 * 60_000;
const KEPT_MS = 30 * DAY_MS;
const KEPT_MESSAGES = 500;

export type Message = {
  id: string;
  at: number;
  text: string;
  /** `waits`: no model could sort it; `why` says so. */
  stage: MessageLine["stage"];
  why?: string;
  /** The parts meant for the First Mate itself. Without a `reply` it still has to find one. */
  toMe?: string[];
  reply?: string;
  /** The documents the Owner asks it to change, and those it did. */
  changes?: MateDocument[];
  changed?: MateDocument[];
  /** Of all runs for it and its requests, by list prices. */
  costUsd?: number;
};

export type LegTask = { id: string; key: string; title: string; /** Whether the request began it. */ began: boolean };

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
  tasks?: LegTask[];
  /** Why the group sent it back. */
  reason?: string;
  endedAt?: number;
  /** With `calling-back`: the Owner knows that the tasks it began are closed. */
  stopWork?: boolean;
  /** With `calling-back`: it was `sending` until then, so its engine need not have it. */
  unsent?: boolean;
  /** With `calling-back`: where the Owner sends it once this leg has ended, and when they said so. */
  next?: { to: GroupName; at: number };
  /** What calling back could not undo. */
  left?: string[];
};

export type Request = {
  id: string;
  message: string;
  words: string;
  /** The oldest first. */
  legs: Leg[];
  /** It asks the Owner: the groups it is likely for, and what is unclear. */
  ask?: { likely: string[]; why: string; at: number };
  /** The Owner's replies to such questions, sent along under the words. */
  added?: string[];
  /** When the Owner called it back while it was with no group. */
  calledBack?: number;
};

export type GroupName = { id: string; name: string };
/** Where a request goes: to one group, or to the Owner with a question. */
export type Goes = { to: GroupName; by: Leg["by"] } | { asks: { likely: string[]; why: string } };
/** What became of a message, saved in one write. `toMe` without a `reply` is a question, or a wish to have `changes` made. */
export type SortedMessage = { requests: { words: string; goes: Goes }[]; answers: { request: string; to: GroupName; added: string }[]; toMe?: string[]; reply?: string; changes?: MateDocument[]; costUsd: number };
/** The First Mate's own answer. */
export type Answered = { reply: string; changed: MateDocument[]; costUsd: number };

export type RequestState = RequestLine["state"];

/** What the screens call its state. */
export function stateOf({ ask, legs, calledBack }: Pick<Request, "ask" | "legs" | "calledBack">): RequestState {
  if (calledBack !== undefined) return "called-back";
  if (ask) return "asks";
  switch (legs.at(-1)?.state) {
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

/** What a group is sent: the Owner's words, and under them what they answered. */
export const sentText = ({ words, added = [] }: Pick<Request, "words" | "added">): string => [words, ...added].join("\n\n");

export type Requests = {
  /** The oldest first. */
  messages: () => readonly Message[];
  requests: () => readonly Request[];
  request: (id: string) => Request | undefined;
  /** What of the file could not be read, a sentence. */
  problem: () => string | undefined;
  add: (text: string) => Message;
  /** No model could sort it now. */
  waits: (message: string, why: string) => void;
  /** Nothing is changed of a message that was sorted before. */
  sorted: (message: string, to: SortedMessage) => void;
  /** Nothing is changed of a message that has a reply. */
  answered: (message: string, answer: Answered) => void;
  /** Another leg begins, or the Owner is asked; a question that was open is answered. `ends`: why the last leg comes back in the same write. */
  goesOn: (request: string, goes: Goes, more?: { costUsd?: number; ends?: string }) => void;
  /** A leg moves on. An unknown `askId` changes nothing. */
  leg: (askId: string, change: Partial<Pick<Leg, "state" | "tasks" | "reason">>) => void;
  /** The Owner calls back what no group has: a request that asks or is looked for, or a whole message that is not sorted. */
  closes: (id: string) => void;
  /** The Owner calls this leg back; `next` is where it goes then. Of two such words the later one says where to, and a yes to closing its tasks stands. */
  callsBack: (askId: string, how: { stopWork: boolean; next?: GroupName }) => void;
  /** The leg has ended, and the next one the Owner chose begins in the same write. */
  calledBack: (askId: string, left: string[]) => void;
  /** The next leg begins, though this one has not ended: nobody waits for an engine that is away. */
  sendsNext: (askId: string) => void;
  /** Work turned up that the Owner was not asked about: the group keeps the request. */
  staysWith: (askId: string, tasks: LegTask[]) => void;
};

export type RequestsOptions = { workspace: string; changed?: () => void; say: (words: string) => void; now?: () => number };

type Saved = { messages: Message[]; requests: Request[] };

/** Nothing is on its way, asked, looked for or being called back any more. */
const isSettled = (request: Request): boolean => ["taken", "called-back"].includes(stateOf(request)) && request.legs.every(({ state }) => state !== "calling-back");

/** The First Mate has to answer a part of it. */
export const isUnanswered = ({ stage, toMe, reply }: Message): boolean => stage === "sorted" && toMe !== undefined && reply === undefined;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
function savedIn(text: string): Saved {
  const read: unknown = JSON.parse(text);
  if (!isObject(read) || read.format !== FORMAT || !Array.isArray(read.messages) || !Array.isArray(read.requests)) throw new Error("it is not a record of this version");
  const isMessage = (each: unknown): boolean => isObject(each) && typeof each.id === "string" && typeof each.at === "number" && typeof each.text === "string" && typeof each.stage === "string";
  const isLeg = (each: unknown): boolean => isObject(each) && typeof each.group === "string" && typeof each.askId === "string" && typeof each.state === "string";
  const isRequest = (each: unknown): boolean => isObject(each) && typeof each.id === "string" && typeof each.message === "string" && typeof each.words === "string" && Array.isArray(each.legs) && each.legs.every(isLeg);
  if (!read.messages.every(isMessage) || !read.requests.every(isRequest)) throw new Error("a part of it is damaged");
  return { messages: read.messages as Message[], requests: read.requests as Request[] };
}

export function requestsIn({ workspace, changed = () => {}, say, now = Date.now }: RequestsOptions): Requests {
  const file = join(workspace, REQUESTS_FILE);
  let problem: string | undefined;
  /** The file is there and can be neither read nor moved: nothing is written over it. */
  let isStuck = false;
  let saved: Saved = { messages: [], requests: [] };
  try {
    const text = whenThere(() => readFileSync(file, "utf8"));
    if (text !== undefined) saved = savedIn(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const aside = join(dirname(file), `requests.damaged-${now()}.json`);
    try {
      renameSync(file, aside);
      problem = `The First Mate’s messages could not be read, so it began a new list. The old one is kept as ${aside}.`;
      say(`${file} was put aside as ${aside}: ${reason}`);
    } catch (second) {
      isStuck = true;
      problem = `The First Mate’s messages cannot be read, so it takes no new ones: ${file}.`;
      say(`${file} cannot be read (${reason}) and cannot be put aside (${String(second)})`);
    }
  }

  const withoutOld = ({ messages, requests }: Saved): Saved => {
    const isOver = (message: Message): boolean => message.stage === "sorted" && !isUnanswered(message) && requests.every((request) => request.message !== message.id || isSettled(request));
    let over = messages.length - KEPT_MESSAGES;
    const gone = new Set(
      messages.flatMap((message) => {
        if (!isOver(message) || (over <= 0 && message.at >= now() - KEPT_MS)) return [];
        over -= 1;
        return [message.id];
      }),
    );
    return { messages: messages.filter(({ id }) => !gone.has(id)), requests: requests.filter(({ message }) => !gone.has(message)) };
  };
  /** What `edit` makes of a copy is written, and holds from then on: a write that fails changes nothing. */
  const change = <T>(edit: (draft: Saved) => T): T => {
    if (isStuck) throw new Error(problem);
    const draft = structuredClone(saved);
    const answer = edit(draft);
    const next = withoutOld(draft);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(join(workspace, FOLDER, ".gitignore"), "*\n");
    writeWhole(file, `${JSON.stringify({ format: FORMAT, ...next })}\n`);
    saved = next;
    changed();
    return answer;
  };

  const goes = (request: Request, where: Goes, at = now()): void => {
    delete request.calledBack;
    if ("asks" in where) request.ask = { ...where.asks, at: now() };
    else {
      delete request.ask;
      request.legs.push({ group: where.to.id, groupName: where.to.name, by: where.by, askId: randomUUID(), at, state: "sending" });
    }
  };
  /** Its time is that of the Owner's word: after a restart it waits as what was written before does. */
  const goesNext = (leg: Leg, request: Request): void => {
    const { next } = leg;
    delete leg.next;
    if (next) goes(request, { to: next.to, by: "owner" }, next.at);
  };
  /** Edits the leg in the draft. An unknown `askId` changes nothing. */
  const changeLeg = (askId: string, edit: (leg: Leg, request: Request) => void): void => {
    if (!saved.requests.some(({ legs }) => legs.some((each) => each.askId === askId))) return;
    change((draft) => {
      for (const request of draft.requests) for (const leg of request.legs) if (leg.askId === askId) return edit(leg, request);
    });
  };
  const addCost = (draft: Saved, id: string, costUsd: number | undefined): void => {
    const message = draft.messages.find((each) => each.id === id);
    if (message && costUsd) message.costUsd = Number(((message.costUsd ?? 0) + costUsd).toFixed(6));
  };

  return {
    messages: () => saved.messages,
    requests: () => saved.requests,
    request: (id) => saved.requests.find((each) => each.id === id),
    problem: () => problem,
    add: (words) =>
      change((draft) => {
        const message: Message = { id: randomUUID(), at: now(), text: words, stage: "sorting" };
        draft.messages.push(message);
        return message;
      }),
    waits(id, why) {
      const { stage, why: before } = saved.messages.find((each) => each.id === id) ?? { stage: "sorted" };
      if (stage === "sorted" || (stage === "waits" && before === why)) return;
      change((draft) => Object.assign(draft.messages.find((each) => each.id === id) ?? {}, { stage: "waits", why }));
    },
    sorted(id, { requests, answers, toMe, reply, changes, costUsd }) {
      if ((saved.messages.find((each) => each.id === id)?.stage ?? "sorted") === "sorted") return;
      change((draft) => {
        const message = draft.messages.find((each) => each.id === id);
        if (!message) return;
        delete message.why;
        Object.assign(message, { stage: "sorted" }, toMe ? { toMe } : {}, reply === undefined ? {} : { reply }, changes ? { changes } : {});
        addCost(draft, id, costUsd);
        for (const { request, to, added } of answers) {
          const asked = draft.requests.find((each) => each.id === request && each.ask);
          if (!asked) continue;
          asked.added = [...(asked.added ?? []), added];
          goes(asked, { to, by: "owner" });
        }
        for (const { words, goes: where } of requests) {
          const request: Request = { id: randomUUID(), message: id, words, legs: [] };
          goes(request, where);
          draft.requests.push(request);
        }
      });
    },
    answered(id, { reply, changed, costUsd }) {
      if (!saved.messages.some((each) => each.id === id && isUnanswered(each))) return;
      change((draft) => {
        Object.assign(draft.messages.find((each) => each.id === id) ?? {}, { reply }, changed.length > 0 ? { changed } : {});
        addCost(draft, id, costUsd);
      });
    },
    goesOn(id, where, { costUsd, ends } = {}) {
      change((draft) => {
        const request = draft.requests.find((each) => each.id === id);
        if (!request) return;
        addCost(draft, request.message, costUsd);
        const last = request.legs.at(-1);
        if (last && ends !== undefined) Object.assign(last, { state: "back", reason: ends, endedAt: now() });
        goes(request, where);
      });
    },
    leg: (askId, to) =>
      changeLeg(askId, (leg) => {
        const ends = (to.state === "back" || to.state === "called-back") && leg.endedAt === undefined;
        Object.assign(leg, to, ends ? { endedAt: now() } : {});
      }),
    closes(id) {
      change((draft) => {
        const message = draft.messages.find((each) => each.id === id && each.stage !== "sorted");
        if (message) {
          message.stage = "sorted";
          delete message.why;
          draft.requests.push({ id: randomUUID(), message: id, words: message.text.trim(), legs: [], calledBack: now() });
        }
        const request = draft.requests.find((each) => each.id === id);
        if (!request) return;
        delete request.ask;
        request.calledBack = now();
      });
    },
    callsBack: (askId, { stopWork, next }) =>
      changeLeg(askId, (leg) => {
        if (leg.state === "sending") leg.unsent = true;
        leg.state = "calling-back";
        if (stopWork) leg.stopWork = true;
        if (next) leg.next = { to: next, at: now() };
        else delete leg.next;
      }),
    calledBack: (askId, left) =>
      changeLeg(askId, (leg, request) => {
        delete leg.stopWork;
        delete leg.unsent;
        Object.assign(leg, { state: "called-back", endedAt: now() }, left.length > 0 ? { left } : {});
        goesNext(leg, request);
      }),
    sendsNext: (askId) => changeLeg(askId, goesNext),
    staysWith: (askId, tasks) =>
      changeLeg(askId, (leg) => {
        delete leg.unsent;
        delete leg.next;
        Object.assign(leg, { state: "taken", tasks });
      }),
  };
}

/** The messages for the screen: those with something open, and those of the last 24 hours. `waits` says why a leg has not reached its leader. */
export function messageLines({ messages, requests }: Pick<Requests, "messages" | "requests">, now: number, waits: (askId: string) => string | undefined): MessageLine[] {
  const lineOf = (request: Request): RequestLine => {
    const { id, words, legs, ask, calledBack } = request;
    const state = stateOf(request);
    const last = legs.at(-1);
    const isWith = last !== undefined && last.state !== "back" && calledBack === undefined;
    // The one it began says more of it than one it only told something.
    const task = isWith ? (last.tasks?.find(({ began }) => began) ?? last.tasks?.[0]) : undefined;
    const left = legs.flatMap((leg) => leg.left ?? []);
    const why = last?.state === "sending" ? waits(last.askId) : undefined;
    return {
      id,
      words,
      at: calledBack ?? last?.at ?? ask?.at ?? 0,
      state,
      ...(isWith ? { to: last.group } : {}),
      ...(task ? { task: { id: task.id, key: task.key } } : {}),
      ...(state === "sent" && why !== undefined ? { waits: why } : {}),
      ...(ask ? { likely: ask.likely, askedWhy: ask.why } : {}),
      tried: legs.flatMap((leg) => (leg.state === "back" ? [{ to: leg.group, name: leg.groupName, at: leg.endedAt ?? leg.at, said: leg.reason ?? "" }] : [])),
      ...(last?.state === "calling-back" ? { callingBack: last.next ? { next: last.next.to.id } : {} } : {}),
      ...(left.length > 0 ? { left } : {}),
    };
  };
  return messages().flatMap((message): MessageLine[] => {
    const own = requests().filter((each) => each.message === message.id);
    if (message.at < now - DAY_MS && message.stage === "sorted" && !isUnanswered(message) && own.every(isSettled)) return [];
    const { id, at, text, stage, why, reply, changed } = message;
    return [{ id, at, text, stage, ...(why === undefined ? {} : { why }), ...(reply === undefined ? {} : { reply }), ...(isUnanswered(message) ? { answering: true } : {}), ...(changed ? { changed } : {}), requests: own.map(lineOf) }];
  });
}
