// The First Mate's record: the Owner's messages until they are sorted, the requests with the way of each from group to
// group, and the conversations. It is written whole before anything else happens, so a stop at any moment loses no
// message and sends none twice: a message without its answer is sorted again, a conversation without a reply gets it,
// and a leg that is `sending` is handed over again under the same `askId`, by which the group's engine knows a message it
// already has.
//
// The copies of the Owner's files (`files.ts`) follow it. Each is listed here before it is there, is there before a message
// names it, and goes once nothing here names it any more. What a stop leaves between two of these steps goes at the next
// start. What is not listed here is not touched, so with a record that could not be read its copies stay.
//
// The file stays on this Mac, in the engines' folder that git leaves out: a second Mac with it would send all again.

import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { MateFile, Ref } from "../../firstMate/api.ts";
import { ENGINES_FOLDER } from "../engine/offWay.ts";
import type { SentFile } from "../engine/sessionFiles.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { COPIES_FOLDER, copiesIn, type Copy, fitTogether, type InFolder, isCopyId, isPlainName } from "./files.ts";
import { type Answered, type Conversation, type Draft, filesIn, type Goes, type GroupName, isDone, isOver, isUnanswered, type Leg, type Message, questionOf, refOf, type Request, type SortedMessage, stageOf } from "./shapes.ts";

/** Beside the engines' folders, none of which has a name with a dot in front. */
const FOLDER = `${ENGINES_FOLDER}/.first-mate`;
const REQUESTS_FILE = `${FOLDER}/.pomade/requests.json`;
const COMING_FOLDER = `${FOLDER}/.pomade/coming`;
const FORMAT = 1;
const KEPT_MS = 30 * 24 * 60 * 60_000;
/** Of the requests, and of the conversations. */
const KEPT_MOST = 500;

export type Requests = {
  /** Those that are not sorted, and the last greeting; the oldest first, as the other two. */
  messages: () => readonly Message[];
  requests: () => readonly Request[];
  conversations: () => readonly Conversation[];
  request: (id: string) => Request | undefined;
  conversation: (id: string) => Conversation | undefined;
  /** What of the file could not be read, a sentence. */
  problem: () => string | undefined;
  /** The copies of the files that anything here names. */
  copies: {
    /** Undefined when it is gone, as in `pathOf`. */
    read: (file: MateFile) => Buffer | undefined;
    /** Absolute. */
    pathOf: (file: MateFile) => string | undefined;
  };
  file: (id: string) => MateFile | undefined;
  /** All that lies in the folder of the copies, the newest first; `id` is that of a file whose copy it is. */
  folder: () => (InFolder & { id?: string })[];
  /** The Owner takes one away for good, whoever put it there. */
  deletes: (name: string) => void;
  /** Its files are kept once this returns, as it is itself. */
  add: (text: string, files?: readonly SentFile[]) => Message;
  /** No model could sort it now. */
  waits: (message: string, why: string) => void;
  /** Nothing is changed when the message was sorted before, or the Owner said themself what it is. */
  sorted: (message: string, to: SortedMessage) => void;
  /** The Owner says what a message is: a conversation, or a request, for this group or for one that is still to be found. */
  decides: (message: string, as: "conversation" | { goes?: Goes }) => Ref;

  /** The Owner writes in a conversation: the id of what they wrote; undefined when there is no such conversation. */
  talks: (conversation: string, text: string, files?: readonly SentFile[]) => string | undefined;
  /** Nothing is changed of what has a reply. A draft takes the place of the one before. */
  answered: (conversation: string, talk: string, answer: Answered) => void;
  wantsDraft: (conversation: string) => void;
  /** Nothing is changed when the Owner wants none any more. */
  drafted: (conversation: string, draft: Omit<Draft, "id">, costUsd: number) => void;
  dropsDraft: (conversation: string) => void;
  /** The request it makes, the same one for the same draft; undefined when it is not the conversation's draft now. */
  sendsDraft: (conversation: string, draft: string, words: string, to: GroupName, files?: readonly MateFile[]) => Request | undefined;
  /** The conversation's first words become a request, and the conversation goes. */
  becomesRequest: (conversation: string) => Ref | undefined;
  /** A request that is with no group becomes a conversation; one that did already stays that. */
  becomesConversation: (request: string) => Ref | undefined;

  /** Another leg begins, or the Owner is asked; a question that was open is answered. `ends`: why the last leg comes back in the same write. */
  goesOn: (request: string, goes: Goes, more?: { costUsd?: number; ends?: string }) => void;
  /** The copies of these files are gone, so this leg, which its group never had, is none, and the Owner is asked `why`. */
  lacks: (askId: string, files: readonly MateFile[], why: string) => void;
  /** The Owner's answer to that. It goes on with these files too. */
  gets: (request: string, files: readonly SentFile[], goes: Goes) => void;
  /** A leg moves on. An unknown `askId` changes nothing. */
  leg: (askId: string, change: Partial<Pick<Leg, "state" | "turn" | "tasks" | "cards" | "reason">>) => void;
  /** The Owner calls back what no group has: a request that asks or is looked for, or a whole message that is not sorted. */
  closes: (id: string) => void;
  /** The Owner calls this leg back; `next` is what they make of it then. Of two such words the later one says what, and a yes to closing its tasks stands. */
  callsBack: (askId: string, how: { stopWork: boolean; next?: { to?: GroupName } }) => void;
  /** The leg has ended, and what the Owner made of it begins in the same write. */
  calledBack: (askId: string, left: string[]) => void;
  /** What comes next begins, though this leg has not ended: nobody waits for an engine that is away. */
  sendsNext: (askId: string) => void;
  /** Work turned up that the Owner was not asked about: the group keeps the request. */
  staysWith: (askId: string) => void;
};

export type RequestsOptions = { workspace: string; changed?: () => void; say: (words: string) => void; now?: () => number };

type Saved = {
  messages: Message[];
  requests: Request[];
  conversations: Conversation[];
  /** Those that Crew made here and has not taken away. */
  copies: Copy[];
  /** The last ones given out: a number is never given twice, also when its request is long gone. */
  numbers: { requests: number; conversations: number };
  /** Of all its runs, by list prices. */
  costUsd: number;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
function savedIn(text: string): Saved {
  const read: unknown = JSON.parse(text);
  if (!isObject(read) || read.format !== FORMAT || !isObject(read.numbers) || typeof read.costUsd !== "number") throw new Error("it is not a record of this version");
  const { messages, requests, conversations, copies, numbers } = read;
  const areAll = (list: unknown, is: (each: Record<string, unknown>) => boolean): boolean => Array.isArray(list) && list.every((each) => isObject(each) && is(each));
  const areTexts = (...values: unknown[]): boolean => values.every((value) => typeof value === "string");
  const areFiles = (files: unknown): boolean => files === undefined || areAll(files, ({ id, name, kind, size }) => isCopyId(id) && areTexts(name, kind) && typeof size === "number");
  const isWhole =
    areAll(messages, ({ id, at, text, stage, files }) => areTexts(id, text, stage) && typeof at === "number" && areFiles(files)) &&
    areAll(requests, ({ id, number, words, legs, asked, files }) => areTexts(id, words) && areFiles(files) && Number.isInteger(number) && areAll(legs, ({ group, askId, state }) => areTexts(group, askId, state)) && areAll(asked, ({ why, likely }) => areTexts(why) && Array.isArray(likely))) &&
    areAll(conversations, ({ id, number, talks }) => areTexts(id) && Number.isInteger(number) && areAll(talks, ({ id, text, at, files }) => areTexts(id, text) && typeof at === "number" && areFiles(files)) && (talks as unknown[]).length > 0) &&
    areAll(copies, ({ id, name, hash }) => isCopyId(id) && isPlainName(name) && areTexts(hash)) &&
    Number.isInteger(numbers.requests) &&
    Number.isInteger(numbers.conversations);
  if (!isWhole) throw new Error("a part of it is damaged");
  return read as unknown as Saved;
}

const filesOf = ({ messages, requests, conversations }: Pick<Saved, "messages" | "requests" | "conversations">): MateFile[] => [...[...messages, ...requests].flatMap(({ files = [] }) => files), ...conversations.flatMap(filesIn)];

const withFiles = (files: readonly MateFile[] = []): { files?: MateFile[] } => (files.length > 0 ? { files: [...files] } : {});

/** Without those that are over and older than a time, or one too many; `all` has the oldest first. */
function thinned<T>(all: readonly T[], isOpen: (each: T) => boolean, lastOf: (each: T) => number, since: number): T[] {
  let over = all.length - KEPT_MOST;
  return all.filter((each) => {
    if (isOpen(each) || (over <= 0 && lastOf(each) >= since)) return true;
    over -= 1;
    return false;
  });
}

export function requestsIn({ workspace, changed = () => {}, say, now = Date.now }: RequestsOptions): Requests {
  const file = join(workspace, REQUESTS_FILE);
  const copies = copiesIn(join(workspace, COPIES_FOLDER), join(workspace, COMING_FOLDER));
  /** A copy too many does no harm: the next start tries again. */
  const tidied = (tidy: () => void): void => {
    try {
      tidy();
    } catch (error) {
      say(`the copies of the Owner's files were not tidied up: ${String(error)}`);
    }
  };
  let problem: string | undefined;
  /** The file is there and can be neither read nor moved: nothing is written over it. */
  let isStuck = false;
  let saved: Saved = { messages: [], requests: [], conversations: [], copies: [], numbers: { requests: 0, conversations: 0 }, costUsd: 0 };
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

  const withoutOld = ({ requests, conversations, ...others }: Saved): Saved => ({
    ...others,
    requests: thinned(requests, (request) => !isOver(request), ({ at, calledBack = 0, legs }) => Math.max(at, calledBack, legs.at(-1)?.endedAt ?? legs.at(-1)?.at ?? 0), now() - KEPT_MS),
    conversations: thinned(conversations, ({ talks, draft, wantsDraft }) => talks.some(isUnanswered) || draft !== undefined || wantsDraft === true, ({ talks }) => talks.at(-1)?.at ?? 0, now() - KEPT_MS),
  });
  const write = (next: Saved): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(join(workspace, FOLDER, ".gitignore"), "*\n");
    writeWhole(file, `${JSON.stringify({ format: FORMAT, ...next })}\n`);
    saved = next;
  };
  /** Takes away the copies that nothing here names any more. */
  const tidy = (): void =>
    tidied(() => {
      const named = new Set(filesOf(saved).map(({ id }) => id));
      const over = saved.copies.filter(({ id }) => !named.has(id));
      copies.remove(over);
      if (over.length > 0) write({ ...saved, copies: saved.copies.filter((each) => !over.includes(each)) });
    });
  if (!isStuck) tidy();

  /** What `edit` makes of a copy is written, and holds from then on: a write that fails changes nothing. */
  const change = <T>(edit: (draft: Saved) => T): T => {
    if (isStuck) throw new Error(problem);
    const draft = structuredClone(saved);
    const answer = edit(draft);
    write(withoutOld(draft));
    tidy();
    changed();
    return answer;
  };
  /** Without its message no copy stays. */
  const keeping = <T>(given: readonly SentFile[], edit: (files: { files?: MateFile[] }) => T): T => {
    if (isStuck) throw new Error(problem);
    const planned = copies.plan(given, saved.copies);
    if (planned.length > 0) write({ ...saved, copies: [...saved.copies, ...planned.map(({ copy }) => copy)] });
    try {
      copies.write(planned);
      return edit(withFiles(planned.map(({ file: each }) => each)));
    } catch (error) {
      tidy();
      throw error;
    }
  };
  const copyOf = ({ id }: MateFile): Copy | undefined => saved.copies.find((each) => each.id === id);

  const addCost = (draft: Saved, costUsd = 0): void => void (draft.costUsd = Number((draft.costUsd + costUsd).toFixed(6)));
  const begins = (draft: Saved, { text, files, ...more }: { text: string; files?: MateFile[] } & Partial<Pick<Conversation, "message">>, talk: Partial<Conversation["talks"][number]> = {}): Ref => {
    draft.numbers.conversations += 1;
    const conversation: Conversation = { id: randomUUID(), number: draft.numbers.conversations, ...more, talks: [{ id: randomUUID(), at: now(), text, ...withFiles(files), ...talk }] };
    draft.conversations.push(conversation);
    return refOf(conversation);
  };
  const makes = (draft: Saved, given: Pick<Request, "words" | "at"> & Partial<Pick<Request, "message" | "from" | "draft" | "files">>): Request => {
    draft.numbers.requests += 1;
    const request: Request = { id: randomUUID(), number: draft.numbers.requests, ...given, legs: [], asked: [] };
    draft.requests.push(request);
    return request;
  };
  const withMessage = (message: string | undefined): { message?: string } => (message === undefined ? {} : { message });

  const goes = (request: Request, where: Goes, { at = now(), words, files = [] }: { at?: number; words?: string; files?: readonly MateFile[] } = {}): void => {
    delete request.calledBack;
    const question = questionOf(request);
    if (question) question.over = { at: now(), ...("to" in where ? { to: where.to.name } : {}), ...(words === undefined ? {} : { words }), ...(files.length > 0 ? { files: files.map(({ name }) => name) } : {}) };
    if ("asks" in where) request.asked.push({ ...where.asks, at: now() });
    else request.legs.push({ group: where.to.id, groupName: where.to.name, by: where.by, askId: randomUUID(), at, state: "sending" });
  };
  /** The Owner takes it back while it is with no group. */
  const ends = (request: Request): void => {
    const question = questionOf(request);
    if (question) question.over = { at: now() };
    if (stageOf(request) !== "called-back") request.calledBack = now();
  };
  const toConversation = (draft: Saved, request: Request): Ref => {
    request.became ??= begins(draft, { text: request.words, ...withFiles(request.files), ...withMessage(request.message) });
    return request.became;
  };
  /** Its time is that of the Owner's word: after a restart it waits as what was written before does. */
  const goesNext = (leg: Leg, request: Request, draft: Saved): void => {
    const { next } = leg;
    delete leg.next;
    if (next?.to) goes(request, { to: next.to, by: "owner" }, { at: next.at });
    else if (next) toConversation(draft, request);
  };
  /** Edits the leg in the draft. An unknown `askId` changes nothing. */
  const changeLeg = (askId: string, edit: (leg: Leg, request: Request, draft: Saved) => void): void => {
    if (!saved.requests.some(({ legs }) => legs.some((each) => each.askId === askId))) return;
    change((draft) => {
      for (const request of draft.requests) for (const leg of request.legs) if (leg.askId === askId) return edit(leg, request, draft);
    });
  };
  /** Edits the conversation in the draft, when there is one the edit is for. */
  const changeTalks = <T>(id: string, isFor: (conversation: Conversation) => boolean, edit: (conversation: Conversation, draft: Saved) => T): T | undefined => {
    if (!saved.conversations.some((each) => each.id === id && isFor(each))) return undefined;
    return change((draft) => {
      const conversation = draft.conversations.find((each) => each.id === id);
      return conversation && edit(conversation, draft);
    });
  };
  const putDraft = (conversation: Conversation, draft: Omit<Draft, "id">): void => void (conversation.draft = { id: randomUUID(), ...draft });
  const messageNow = (id: string): Message | undefined => saved.messages.find((each) => each.id === id);

  return {
    messages: () => saved.messages,
    requests: () => saved.requests,
    conversations: () => saved.conversations,
    request: (id) => saved.requests.find((each) => each.id === id),
    conversation: (id) => saved.conversations.find((each) => each.id === id),
    problem: () => problem,
    copies: {
      read(given) {
        const copy = copyOf(given);
        return copy && copies.read(copy);
      },
      pathOf(given) {
        const copy = copyOf(given);
        return copy && copies.pathOf(copy);
      },
    },
    folder: () =>
      copies.list().map((each) => {
        const id = saved.copies.find(({ name }) => name === each.name.normalize("NFC"))?.id;
        return { ...each, ...(id === undefined ? {} : { id }) };
      }),
    deletes(name) {
      copies.delete(name);
      const isIt = (each: Copy): boolean => each.name === name.normalize("NFC");
      // From now on a file of this name is another one.
      if (saved.copies.some(isIt)) write({ ...saved, copies: saved.copies.filter((each) => !isIt(each)) });
      changed();
    },
    file: (id) => filesOf(saved).find((each) => each.id === id),
    add: (text, given = []) =>
      keeping(given, (files) =>
        change((draft) => {
          const message: Message = { id: randomUUID(), at: now(), text, ...files, stage: "sorting" };
          draft.messages = [...draft.messages.filter(({ stage }) => stage !== "replied"), message];
          return message;
        }),
      ),
    waits(id, why) {
      const message = messageNow(id);
      if (!message || !(message.stage === "sorting" || (message.stage === "waits" && message.why !== why))) return;
      change((draft) => Object.assign(draft.messages.find((each) => each.id === id) ?? {}, { stage: "waits", why }));
    },
    sorted(id, { requests, answers, talk, unsure, reply, costUsd }) {
      if (!["sorting", "waits"].includes(messageNow(id)?.stage ?? "")) return;
      change((draft) => {
        const { at, files = [] } = draft.messages.find((each) => each.id === id) ?? { at: now() };
        const all = withFiles(files);
        const said = reply === undefined ? {} : { reply };
        const left: Message[] = unsure ? [{ id, at, text: unsure.words, ...all, stage: "asks", why: unsure.why, ...said }] : reply === undefined ? [] : [{ id, at, text: messageNow(id)?.text ?? "", stage: "replied", ...said }];
        draft.messages = draft.messages.flatMap((each) => (each.id === id ? left : [each]));
        addCost(draft, costUsd);
        for (const { request, to, added } of answers) {
          const asks = draft.requests.find((each) => each.id === request && questionOf(each));
          if (!asks) continue;
          const together = [...(asks.files ?? []), ...files];
          const fit = fitTogether(together);
          if (fit) Object.assign(asks, withFiles(together));
          goes(asks, { to, by: "owner" }, { words: added });
          // More than one message takes: the later ones go to the same group right behind it.
          if (!fit) goes(makes(draft, { message: id, at, words: added, ...all }), { to, by: "owner" });
        }
        for (const { words, goes: where } of requests) goes(makes(draft, { message: id, at, words, ...all }), where);
        if (talk) begins(draft, { message: id, text: talk.words, ...all }, { at, ...(talk.changes.length > 0 ? { changes: talk.changes } : {}) });
      });
    },
    decides: (id, as) =>
      change((draft) => {
        const message = draft.messages.find((each) => each.id === id);
        if (!message) throw new Error("the message is not there any more");
        draft.messages = draft.messages.filter((each) => each !== message);
        if (as === "conversation") return begins(draft, { message: id, text: message.text.trim(), ...withFiles(message.files) }, { at: message.at });
        const request = makes(draft, { message: id, at: message.at, words: message.text.trim(), ...withFiles(message.files) });
        if (as.goes) goes(request, as.goes);
        return refOf(request);
      }),

    talks: (id, text, given = []) =>
      saved.conversations.some((each) => each.id === id)
        ? keeping(given, (files) =>
            changeTalks(id, () => true, ({ talks }) => {
              const talk = { id: randomUUID(), at: now(), text, ...files };
              talks.push(talk);
              return talk.id;
            }),
          )
        : undefined,
    answered: (id, talk, { reply, changed, title, draft: written, costUsd }) =>
      void changeTalks(id, ({ talks }) => talks.some((each) => each.id === talk && isUnanswered(each)), (conversation, draft) => {
        Object.assign(conversation.talks.find((each) => each.id === talk) ?? {}, { reply }, changed.length > 0 ? { changed } : {});
        if (title !== undefined) conversation.title ??= title;
        if (written) putDraft(conversation, written);
        addCost(draft, costUsd);
      }),
    wantsDraft: (id) => void changeTalks(id, () => true, (conversation) => void (conversation.wantsDraft = true)),
    drafted: (id, written, costUsd) =>
      void changeTalks(id, ({ wantsDraft }) => wantsDraft === true, (conversation, draft) => {
        delete conversation.wantsDraft;
        putDraft(conversation, written);
        addCost(draft, costUsd);
      }),
    dropsDraft: (id) =>
      void changeTalks(id, ({ draft, wantsDraft }) => draft !== undefined || wantsDraft === true, (conversation) => {
        delete conversation.draft;
        delete conversation.wantsDraft;
      }),
    sendsDraft(id, written, words, to, files) {
      const sent = saved.requests.find(({ draft }) => draft === written);
      if (sent) return sent;
      return changeTalks(id, ({ draft }) => draft?.id === written, (conversation, draft) => {
        delete conversation.draft;
        const request = makes(draft, { at: now(), words, from: refOf(conversation), draft: written, ...withFiles(files) });
        goes(request, { to, by: "owner" });
        return request;
      });
    },
    becomesRequest: (id) =>
      changeTalks(id, () => true, (conversation, draft) => {
        draft.conversations = draft.conversations.filter((each) => each !== conversation);
        for (const request of draft.requests) if (request.became?.id === id) delete request.became;
        const [first] = conversation.talks;
        return refOf(makes(draft, { at: first?.at ?? now(), words: first?.text.trim() ?? "", ...withFiles(first?.files), ...withMessage(conversation.message) }));
      }),
    becomesConversation(id) {
      const request = saved.requests.find((each) => each.id === id);
      if (!request || request.became) return request?.became;
      return change((draft) => {
        const own = draft.requests.find((each) => each.id === id);
        if (!own) return undefined;
        ends(own);
        return toConversation(draft, own);
      });
    },

    goesOn(id, where, { costUsd, ends: why } = {}) {
      change((draft) => {
        const request = draft.requests.find((each) => each.id === id);
        if (!request) return;
        addCost(draft, costUsd);
        const last = request.legs.at(-1);
        if (last && why !== undefined) Object.assign(last, { state: "back", reason: why, endedAt: now() });
        goes(request, where);
      });
    },
    lacks: (askId, lost, why) =>
      changeLeg(askId, (leg, request) => {
        const left = request.files?.filter((each) => lost.every(({ id }) => id !== each.id));
        delete request.files;
        Object.assign(request, withFiles(left));
        request.legs = request.legs.filter((each) => each !== leg);
        goes(request, { asks: { likely: [leg.group], why, gone: { names: lost.map(({ name }) => name), to: { id: leg.group, name: leg.groupName } } } });
      }),
    gets: (id, given, where) =>
      keeping(given, ({ files = [] }) =>
        change((draft) => {
          const request = draft.requests.find((each) => each.id === id);
          if (!request) return;
          Object.assign(request, withFiles([...(request.files ?? []), ...files]));
          goes(request, where, { files });
        }),
      ),
    leg: (askId, to) =>
      changeLeg(askId, (leg) => {
        Object.assign(leg, to);
        if (leg.state !== "back" && leg.state !== "called-back" && !isDone(leg)) delete leg.endedAt;
        else leg.endedAt ??= now();
      }),
    closes(id) {
      change((draft) => {
        const message = draft.messages.find((each) => each.id === id);
        draft.messages = draft.messages.filter((each) => each !== message);
        const request = message ? makes(draft, { message: id, at: message.at, words: message.text.trim(), ...withFiles(message.files) }) : draft.requests.find((each) => each.id === id);
        if (request) ends(request);
      });
    },
    callsBack: (askId, { stopWork, next }) =>
      changeLeg(askId, (leg) => {
        if (leg.state === "sending") leg.unsent = true;
        leg.state = "calling-back";
        if (stopWork) leg.stopWork = true;
        if (next) leg.next = { ...next, at: now() };
        else delete leg.next;
      }),
    calledBack: (askId, left) =>
      changeLeg(askId, (leg, request, draft) => {
        delete leg.stopWork;
        delete leg.unsent;
        Object.assign(leg, { state: "called-back", endedAt: now() }, left.length > 0 ? { left } : {});
        goesNext(leg, request, draft);
      }),
    sendsNext: (askId) => changeLeg(askId, goesNext),
    staysWith: (askId) =>
      changeLeg(askId, (leg) => {
        delete leg.unsent;
        delete leg.next;
        leg.state = "there";
      }),
  };
}
