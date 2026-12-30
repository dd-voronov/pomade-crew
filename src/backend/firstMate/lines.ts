// The record in the shapes the First Mate's screen reads: requests and conversations as lines of a list, one of them
// whole, and those that hold what the Owner looks for.

import { isOfCrew, isWaiting } from "../../cards/ofCrew.ts";
import type { ConversationLine, ConversationWhole, CrewUpdate, FindAnswer, FirstMateAnswer, RequestLine, RequestWhole } from "../../firstMate/api.ts";
import type { OwnShown } from "../engine/cardShapes.ts";
import { namesOf } from "./files.ts";
import { shortened } from "./knows.ts";
import { mentionsIn, sameNumber } from "./mentions.ts";
import type { Requests } from "./record.ts";
import { type Conversation, filesIn, isDone, isOpenTask, isOver, isUnanswered, legWith, questionOf, refOf, type Request, stageOf } from "./shapes.ts";

const WORDS_MAX = 160;
const TITLE_MAX = 60;
/** Of each kind, beside those that are open. */
const LISTED = 100;
const FOUND = 50;

export type Lists = Pick<FirstMateAnswer, "sorting" | "requests" | "conversations">;
/** What the First Mate asks the Owner: which of the two a message is, which group a request is for, or files of it that are gone. */
export type AskedOwner = { id: string; asks: "kind" | "group" | "files"; words: string };
export const questionsIn = ({ sorting, requests }: Pick<Lists, "sorting" | "requests">): AskedOwner[] => [
  ...sorting.flatMap(({ id, stage, text }): AskedOwner[] => (stage === "asks" ? [{ id, asks: "kind", words: shortened(text, WORDS_MAX) }] : [])),
  ...requests.flatMap(({ id, asks, words }): AskedOwner[] => (asks ? [{ id, asks: asks.gone ? "files" : "group", words }] : [])),
];
/** The groups that need the Owner, and one for each question. */
const numberOf = (cards: readonly OwnShown[], questions: readonly AskedOwner[]): number => new Set(cards.flatMap(({ groupId, row }) => (isOfCrew(row) && isWaiting(row) ? [groupId] : []))).size + questions.length;

export type OnRow = { number: number; questions: readonly AskedOwner[]; update?: CrewUpdate | undefined };
/** What its line in Pomade says. Off, the First Mate asks nothing and counts no card, but an update of Crew is told all the same. */
export function onRow(isOn: boolean, cards: readonly OwnShown[], lists: Pick<Lists, "sorting" | "requests">, update: CrewUpdate | undefined): OnRow {
  const questions = isOn ? questionsIn(lists) : [];
  return { number: (isOn ? numberOf(cards, questions) : 0) + (update ? 1 : 0), questions, update };
}

export type Lines = {
  lists: () => Lists;
  request: (id: string) => RequestWhole | undefined;
  conversation: (id: string) => ConversationWhole | undefined;
  find: (text: string) => FindAnswer;
};
export type LinesOptions = {
  record: Pick<Requests, "messages" | "requests" | "conversations" | "request" | "conversation">;
  /** Why a leg has not reached its leader. */
  waits: (askId: string) => string | undefined;
  /** What waits on the Owner (`waitingOn`). */
  waiting: () => ReadonlySet<string>;
};

/** A card's id is its own only within its group. */
export const cardKey = (groupId: string, cardId: string): string => `${groupId}/${cardId}`;
/** The cards that wait on the Owner, and the ids of the tasks they are for. */
export const waitingOn = (cards: readonly OwnShown[]): ReadonlySet<string> => new Set(cards.flatMap(({ groupId, row }) => (isOfCrew(row) && isWaiting(row) ? [cardKey(groupId, row.cardId), ...(row.taskId === null ? [] : [row.taskId])] : [])));

/** Where a request stands, for its line. */
export function stateOf(request: Request, waiting: ReadonlySet<string>): RequestLine["state"] {
  const last = request.legs.at(-1);
  switch (stageOf(request)) {
    case "called-back":
      return "called-back";
    case "asks":
      return "needs-you";
    case "looking":
      return "on-its-way";
    case "sent":
      return last?.turn === "heard" ? "in-work" : "on-its-way";
    case "taken":
      if (last && ((last.tasks ?? []).some((task) => isOpenTask(task) && waiting.has(task.id)) || (last.cards ?? []).some((card) => waiting.has(cardKey(last.group, card))))) return "needs-you";
      return last && isDone(last) ? "done" : "in-work";
  }
}

export const titleOf = ({ title, talks }: Pick<Conversation, "title" | "talks">): string => title ?? shortened(talks[0]?.text.trim() || namesOf(talks[0]?.files ?? []), TITLE_MAX);

export function linesOf({ record, waits, waiting }: LinesOptions): Lines {
  const requestLine = (request: Request, cards: ReadonlySet<string>): RequestLine => {
    const { message, at, words, files, legs, from, became } = request;
    const [state, question, last, holding] = [stateOf(request, cards), questionOf(request), legs.at(-1), legWith(request)];
    // The one it began says more of it than one it only told something.
    const task = last?.tasks?.find(({ began }) => began) ?? last?.tasks?.[0];
    const why = holding?.state === "sending" ? waits(holding.askId) : undefined;
    return {
      ...refOf(request),
      ...(message === undefined ? {} : { message }),
      at,
      words: shortened(words, WORDS_MAX),
      ...(files ? { files } : {}),
      state,
      ...(holding ? { to: { id: holding.group, name: holding.groupName } } : {}),
      ...(task ? { task: { id: task.id, key: task.key } } : {}),
      ...(why === undefined ? {} : { waits: why }),
      ...(question ? { asks: { likely: question.likely, why: question.why, ...(question.gone ? { gone: question.gone.names } : {}) } } : {}),
      ...(last?.state === "calling-back" ? { callingBack: last.next ? (last.next.to ? { next: last.next.to.id } : { becomes: "conversation" }) : {} } : {}),
      ...(from ? { from } : {}),
      ...(became ? { became } : {}),
    };
  };
  const conversationLine = (conversation: Conversation): ConversationLine => {
    const { id, message, talks, draft } = conversation;
    const files = filesIn(conversation);
    return {
      ...refOf(conversation),
      ...(message === undefined ? {} : { message }),
      title: titleOf(conversation),
      at: talks.at(-1)?.at ?? 0,
      ...(talks.some(isUnanswered) ? { answering: true } : {}),
      ...(draft ? { draft: true } : {}),
      requests: record.requests().flatMap(({ from, ...request }) => (from?.id === id ? [refOf(request)] : [])),
      ...(files.length > 0 ? { files } : {}),
    };
  };
  /** The newest first. */
  const latest = <T>(all: readonly T[], isOpen: (each: T) => boolean): T[] => all.filter((each, at) => at >= all.length - LISTED || isOpen(each)).reverse();
  const byDate = (a: ConversationLine, b: ConversationLine): number => b.at - a.at;

  return {
    lists() {
      const cards = waiting();
      return {
        sorting: [...record.messages()].reverse(),
        requests: latest(record.requests(), (request) => !isOver(request) || stateOf(request, cards) === "needs-you").map((request) => requestLine(request, cards)),
        conversations: latest(record.conversations(), ({ talks, draft }) => talks.some(isUnanswered) || draft !== undefined).map(conversationLine).sort(byDate),
      };
    },
    request(id) {
      const request = record.request(id);
      if (!request) return undefined;
      return {
        ...requestLine(request, waiting()),
        words: request.words,
        way: request.legs.map(({ group, groupName, by, at, endedAt, state, reason, left }) => ({
          to: group,
          name: groupName,
          by,
          at,
          ...(endedAt === undefined ? {} : { endedAt }),
          is: state === "back" ? "sent-back" : state === "called-back" ? "called-back" : "with",
          ...(reason === undefined ? {} : { said: reason }),
          ...(left ? { left } : {}),
        })),
        asked: request.asked.map(({ why, at, over }) => ({ why, at, ...(over ? { answer: over } : {}) })),
        tasks: request.legs.flatMap(({ group, tasks = [] }) => tasks.map(({ id, key, title, status, outcome = "" }) => ({ id, key, title, groupId: group, status, ...(outcome === "" ? {} : { outcome }) }))),
      };
    },
    conversation(id) {
      const conversation = record.conversation(id);
      if (!conversation) return undefined;
      const { draft: _, ...line } = conversationLine(conversation);
      const { draft, talks, wantsDraft } = conversation;
      return {
        ...line,
        messages: talks.map(({ changes: _, ...talk }) => talk),
        ...(draft ? { draft: { id: draft.id, text: draft.text, ...(draft.group === undefined ? {} : { groupId: draft.group }), ...(line.files ? { files: line.files } : {}) } } : {}),
        ...(wantsDraft ? { drafting: true } : {}),
      };
    },
    find(text) {
      const [mention] = mentionsIn(text);
      const number = mention?.number ?? (/^\d+$/.test(text.trim()) ? Number(text) : undefined);
      const words = text.toLocaleLowerCase().split(/\s+/).filter((word) => word !== "");
      const holds = (kind: "request" | "conversation", own: { number: number }, texts: readonly string[]): boolean => {
        if (mention) return sameNumber(mention, kind, own);
        if (own.number === number) return true;
        const all = texts.join("\n").toLocaleLowerCase();
        return words.every((word) => all.includes(word));
      };
      const cards = waiting();
      return {
        requests: record.requests().filter((request) => holds("request", request, [request.words, namesOf(request.files ?? [])])).slice(-FOUND).reverse().map((request) => requestLine(request, cards)),
        conversations: record.conversations().filter((each) => holds("conversation", each, [each.title ?? "", ...each.talks.flatMap(({ text, files = [], reply = "" }) => [text, namesOf(files), reply])])).map(conversationLine).sort(byDate).slice(0, FOUND),
      };
    },
  };
}
