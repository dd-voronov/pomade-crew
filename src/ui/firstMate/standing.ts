// What the First Mate's screen says of what the backend tells: how the groups stand, where each request is, which
// questions wait, and what is new since the Owner last looked. Plain functions, without the page.

import type { ConversationLine, FirstMateAnswer, GroupLine, Ref, RequestLine, RequestWhole, SortingLine } from "../../firstMate/api";
import { plural } from "../session/heldLines";

export type Card = GroupLine["cards"][number];
export const KINDS: Record<Card["kind"], string> = { decision: "Decision", merge: "Merge", note: "Note" };

export type Kind = "request" | "conversation";
/** The number as the Owner reads and writes it. */
export const numberOf = (kind: Kind, { number }: Pick<Ref, "number">): string => `${kind === "request" ? "R" : "C"}-${number}`;

const oldest = ({ cards }: GroupLine): number => cards[0]?.when ?? Infinity;
/** Those with a card that waits, the one that waits longest first. */
export const needing = (groups: readonly GroupLine[]): GroupLine[] => groups.filter(({ cards }) => cards.length > 0).sort((a, b) => oldest(a) - oldest(b));
export const atWork = (groups: readonly GroupLine[]): GroupLine[] => groups.filter(({ cards, working }) => cards.length === 0 && working.length > 0);
const isIdle = ({ cards, working }: GroupLine): boolean => cards.length === 0 && working.length === 0;
export const notRunning = (groups: readonly GroupLine[]): GroupLine[] => groups.filter((group) => isIdle(group) && group.engine === "failed");
export const quiet = (groups: readonly GroupLine[]): GroupLine[] => groups.filter((group) => isIdle(group) && group.engine !== "failed");

export type WaitingCard = { card: Card; group: GroupLine };
/** All that wait, the oldest first. */
export const waitingCards = (groups: readonly GroupLine[]): WaitingCard[] => groups.flatMap((group) => group.cards.map((card) => ({ card, group }))).sort((a, b) => a.card.when - b.card.when);

/** The project's name; undefined for a card of the leader's own. */
export const projectOf = ({ card: { projectId }, group }: WaitingCard): string | undefined => group.projects.find(({ id }) => id === projectId)?.name;

/** Where a request stands, for its colour and in words. */
export function stateOf({ state, asks, callingBack }: Pick<RequestLine, "state" | "asks" | "callingBack">): { is: RequestLine["state"] | "asks"; words: string } {
  if (asks) return { is: "asks", words: "asks you" };
  if (callingBack) return { is: "called-back", words: "being called back" };
  return { is: state, words: { "on-its-way": "on its way", "in-work": "in work", "needs-you": "needs you", done: "done", "called-back": "called back" }[state] };
}

/** Whether a group has it, so that it can be called back or go to another one. */
export const isOut = ({ state, asks, callingBack }: Pick<RequestLine, "state" | "asks" | "callingBack">): boolean => !asks && !callingBack && state !== "done" && state !== "called-back";

export type Question = { is: "group"; id: string; at: number; request: RequestLine } | { is: "which" | "waits"; id: string; at: number; message: SortingLine };
/** What only the Owner can say: the newest first, and messages that nobody could sort yet after those. */
export function questionsIn({ requests, sorting }: Pick<FirstMateAnswer, "requests" | "sorting">): Question[] {
  const asks: Question[] = [
    ...requests.flatMap((request): Question[] => (request.asks && !request.callingBack ? [{ is: "group", id: request.id, at: request.at, request }] : [])),
    ...sorting.flatMap((message): Question[] => (message.stage === "asks" ? [{ is: "which", id: message.id, at: message.at, message }] : [])),
  ];
  const waits = sorting.flatMap((message): Question[] => (message.stage === "waits" ? [{ is: "waits", id: message.id, at: message.at, message }] : []));
  return [...asks.sort((a, b) => b.at - a.at), ...waits.sort((a, b) => b.at - a.at)];
}

const RECEIPTS = 3;
/** The requests that came of what the Owner just did, by the ids that they follow, until each is put away. */
export const receiptsIn = (requests: readonly RequestLine[], followed: ReadonlySet<string>, gone: ReadonlySet<string>): RequestLine[] =>
  requests
    .filter((request) => (followed.has(request.id) || (request.message !== undefined && followed.has(request.message))) && !request.asks && !request.callingBack && request.state !== "called-back" && !gone.has(request.id))
    .slice(0, RECEIPTS)
    .reverse();

/** `A`, `A and B`, `A, B and C`. */
export const andNames = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`);

/** More names than this in one line are counted. */
const NAMED = 3;
const groupsWords = (groups: readonly GroupLine[]): string => (groups.length > NAMED ? `${groups.length} groups` : andNames(groups.map(({ name }) => name)));

/** What happened since then, a line; undefined when nothing did. */
export function awayWords(groups: readonly GroupLine[], since: number): string | undefined {
  const began = groups.filter(({ cards }) => cards.some(({ when }) => when > since));
  const done = groups.reduce((sum, { finished }) => sum + finished.filter(({ at }) => at > since).length, 0);
  const said = [...(began.length > 0 ? [`${groupsWords(began)} began to need you`] : []), ...(done > 0 ? [`${plural(done, "task")} got done`] : [])];
  return said.length === 0 ? undefined : `While you were away: ${said.join(", and ")}.`;
}

/** A card's id is its own only within its group. */
export const keyOf = ({ card, group }: WaitingCard): string => `${group.id}/${card.id}`;

export const needWords = (groups: readonly GroupLine[]): string => `${groupsWords(groups)} ${groups.length === 1 ? "needs" : "need"} you`;

/** One step of a request's way. `group` stands between `before` and `after`. */
export type Step = { at?: number; before?: string; group?: { id: string; name: string }; after?: string; quote?: string; notes?: string[] };
export function wayOf({ at, from, became, way, tasks }: RequestWhole): Step[] {
  const steps: Step[] = [{ at, before: from ? `You sent it from ${numberOf("conversation", from)}` : "You sent it" }];
  for (const [index, leg] of way.entries()) {
    const group = { id: leg.to, name: leg.name };
    const chosen = leg.by === "owner" && !(index === 0 && from);
    steps.push({ at: leg.at, before: chosen ? "You sent it to" : "Went to", group });
    // Its tasks stand with the last leg to their group.
    if (!way.slice(index + 1).some(({ to }) => to === leg.to)) for (const { groupId, key } of tasks) if (groupId === leg.to) steps.push({ group, after: `made ${key} of it` });
    if (leg.is === "sent-back") steps.push({ ...(leg.endedAt === undefined ? {} : { at: leg.endedAt }), group, after: "sent it back", ...(leg.said ? { quote: leg.said } : {}) });
    if (leg.is === "called-back") steps.push({ ...(leg.endedAt === undefined ? {} : { at: leg.endedAt }), before: "You called it back", ...(leg.left ? { notes: leg.left } : {}) });
  }
  if (became) steps.push({ before: `It goes on as ${numberOf("conversation", became)}` });
  return steps;
}

export type Found = { kind: Kind; id: string; number: string; words: string; at: number; tail: string };
/** Requests and conversations as one list, the newest first. */
export const together = (requests: readonly RequestLine[], conversations: readonly ConversationLine[], tails: { request: (line: RequestLine) => string; conversation: (line: ConversationLine) => string }): Found[] =>
  [
    ...requests.map((line): Found => ({ kind: "request", id: line.id, number: numberOf("request", line), words: wordsOf(line), at: line.at, tail: tails.request(line) })),
    ...conversations.map((line): Found => ({ kind: "conversation", id: line.id, number: numberOf("conversation", line), words: line.title, at: line.at, tail: tails.conversation(line) })),
  ].sort((a, b) => b.at - a.at);

/** What a line says of it; one of only files goes by their names, also when they are gone. */
export const wordsOf = ({ words, files = [], asks }: Pick<RequestLine, "words" | "files" | "asks">): string => (words.trim() !== "" ? words : [...files.map(({ name }) => name), ...(asks?.gone ?? [])].join(", ") || "Files that are gone");

/** As the backend finds them, the Cyrillic С among them. */
const MENTION = /(?<![\p{L}\p{N}-])([RCС])-(\d{1,9})(?![\p{L}\p{N}])/giu;
export type Run = { text: string; mention?: { kind: Kind; number: number } };
/** A text with the numbers that stand for a request or a conversation apart. */
export function runsOf(text: string): Run[] {
  const runs: Run[] = [];
  let done = 0;
  for (const found of text.matchAll(MENTION)) {
    const [whole, letter = "", number = ""] = found;
    if (found.index > done) runs.push({ text: text.slice(done, found.index) });
    runs.push({ text: whole, mention: { kind: letter.toUpperCase() === "R" ? "request" : "conversation", number: Number(number) } });
    done = found.index + whole.length;
  }
  return done < text.length || runs.length === 0 ? [...runs, { text: text.slice(done) }] : runs;
}

/** What stands behind an `@` right before the caret, and where the `@` is. */
export function askedAt(text: string, caret: number): { from: number; words: string } | undefined {
  const words = /(?:^|\s)@([^\s@]*)$/.exec(text.slice(0, caret))?.[1];
  return words === undefined ? undefined : { from: caret - words.length - 1, words };
}

/** Words that come back to the field stand before what was written there meanwhile. */
export const givenBack = (words: string, now: string): string => (now.trim() === "" ? words : `${words}\n\n${now}`);
