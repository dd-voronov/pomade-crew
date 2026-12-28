// What the Owner mentions by its number, `R-12` for a request and `C-5` for a conversation. Code finds it in their own
// words, and looks it up for whoever reads the message: the First Mate's runs and a Group Leader. What it finds is
// quoted line by line, so that nothing in it can pass for anything but a quotation.

import { quotedFile, saidWith } from "./files.ts";
import { shortened } from "./knows.ts";
import type { Requests } from "./record.ts";
import { type Conversation, questionOf, type Request, stageOf, type Talk } from "./shapes.ts";

export type Mention = { kind: "request" | "conversation"; number: number };

/** Also with the Russian letter that looks like a C. */
const MENTION = /(?<![\p{L}\p{N}-])([RCС])-(\d{1,9})(?![\p{L}\p{N}])/giu;
/** More of them in one text are not looked up. */
const MOST = 10;

export function mentionsIn(...texts: string[]): Mention[] {
  const found = new Map<string, Mention>();
  for (const text of texts)
    for (const [, letter = "", number = ""] of text.matchAll(MENTION)) {
      const mention: Mention = { kind: letter.toUpperCase() === "R" ? "request" : "conversation", number: Number(number) };
      found.set(numberOf(mention), mention);
    }
  return [...found.values()].slice(0, MOST);
}
export const numberOf = ({ kind, number }: Mention): string => `${kind === "request" ? "R" : "C"}-${number}`;
export const sameNumber = (mention: Mention, kind: Mention["kind"], { number }: { number: number }): boolean => mention.kind === kind && mention.number === number;

const cutTo = (text: string, most: number): string => (text.length <= most ? text : `${text.slice(0, Math.max(0, most - 1)).replace(/[\uD800-\uDBFF]$/, "")}…`);
export const quoted = (text: string): string => text.replace(/^/gm, "> ");

const attached = (files: Talk["files"] = []): string[] => (files.length === 0 ? [] : [`(The captain attached ${files.map(quotedFile).join(", ")}.)`]);

/** The messages of a conversation as far as they fit once they are quoted, without the oldest, and a word on those. */
export function talksText(talks: readonly Talk[], most: number, mate = "you"): string {
  const shown: string[] = [];
  let room = most;
  for (const { text, files, reply } of [...talks].reverse()) {
    const lines = [`captain: ${text}`, ...attached(files), ...(reply === undefined ? [] : [`${mate}: ${reply}`])].join("\n");
    const size = quoted(lines).length + 1;
    if (size > room && shown.length > 0) break;
    shown.unshift(cutTo(lines, room));
    room -= size;
    if (room <= 0) break;
  }
  const left = talks.length - shown.length;
  return [...(left > 0 ? [`(The first ${left === 1 ? "message is" : `${left} messages are`} left out here.)`] : []), ...shown].join("\n");
}

const STAGES = { looking: "a group is looked for", asks: "the captain is asked which group it is for", sent: "on its way to the group", taken: "the group has it", "called-back": "the captain called it back" } as const;
const onDay = (at: number): string => new Date(at).toLocaleDateString("sv-SE");

function requestText(request: Request, most: number): string {
  const { number, at, legs, asked, words, files, from, became } = request;
  const facts = [
    `R-${number}, a request of ${onDay(at)}: ${STAGES[stageOf(request)]}.${from ? ` It was written in the conversation C-${from.number}.` : ""}${became ? ` It goes on as the conversation C-${became.number}.` : ""}`,
    ...attached(files),
    ...legs.map(({ groupName, state, reason = "", left = [] }) => `It went to ${groupName}${state === "back" ? `, which sent it back: ${reason}` : state === "called-back" ? `, and the captain took it back.${left.map((each) => ` ${each}`).join("")}` : "."}`),
    ...asked.map(({ why, over }) => `The captain was asked: ${why}${over?.to === undefined ? "" : ` They chose ${over.to}.`}${over?.words === undefined ? "" : ` They wrote: ${over.words}`}`),
    ...legs.flatMap(({ tasks = [] }) => tasks.map(({ key, title, status, outcome = "" }) => `Task ${key} "${title}": ${{ open: "not begun", active: "in work", done: "done", dropped: "closed without a result" }[status]}.${outcome === "" ? "" : ` ${shortened(outcome, 500)}`}`)),
  ].join("\n");
  // The words are the longest of it, and its beginning says most.
  return cutTo(`${cutTo(facts, Math.ceil(most / 2))}\nThe captain's words: ${words}`, most);
}
function conversationText({ number, title, talks }: Conversation, most: number, mate: string): string {
  const head = `C-${number}, a conversation of ${onDay(talks[0]?.at ?? 0)} between the captain and the First Mate${title === undefined ? "" : `: ${title}`}`;
  return `${head}\n${talksText(talks, Math.max(0, most - head.length - 60), mate)}`;
}

/** What stands behind these numbers, quoted, in this many characters all together; "" for none. `mate`: what the First Mate is called in it. */
export function lookedUp({ requests, conversations }: Pick<Requests, "requests" | "conversations">, mentions: readonly Mention[], most: number, mate = "you"): string {
  let room = most;
  return mentions
    .map((mention, at) => {
      // Each has its share, and what those before it left.
      const share = Math.floor(room / (mentions.length - at));
      const request = requests().find((each) => sameNumber(mention, "request", each));
      const conversation = conversations().find((each) => sameNumber(mention, "conversation", each));
      const text = request ? requestText(request, share) : conversation ? conversationText(conversation, share, mate) : `${numberOf(mention)}: there is no ${mention.kind} with this number, or it is long gone.`;
      const lines = cutTo(quoted(text), share);
      room -= lines.length;
      return lines;
    })
    .join("\n\n");
}

/** The requests before this one, as lines that tell which one "the same for …" means. */
export const latestText = (requests: readonly Request[]): string[] => requests.map((request) => `R-${request.number} "${shortened(saidWith(request.words, request.files), 120)}": ${questionOf(request) ? "no group yet" : (request.legs.at(-1)?.groupName ?? "no group yet")}`);
