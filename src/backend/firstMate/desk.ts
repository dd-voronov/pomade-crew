// The First Mate at work: takes the Owner's messages, has them sorted one at a time in the order they were written, and
// hands each request over to its group. Beside that, one at a time too, it has the conversations answered. All it needs to
// go on after a stop is in the record. What it cannot do now it tries again: when the account or an engine is another than
// it was, and by itself every few minutes.

import type { CallBackAnswer, DoneAnswer, PickAnswer, SendDraftAnswer, SwitchAnswer, SwitchTo } from "../../firstMate/api.ts";
import { FILE_BYTES } from "../../engine/sessionApi.ts";
import type { GroupList } from "../../groups/api.ts";
import type { SentFile } from "../engine/sessionFiles.ts";
import { type Answerer, TEXT_MAX } from "./answer.ts";
import type { Delivery } from "./delivery.ts";
import { fitTogether, saidWith } from "./files.ts";
import { followingOf } from "./following.ts";
import { handingOf } from "./handing.ts";
import type { Knowledge } from "./knows.ts";
import { laneOf } from "./lane.ts";
import { type Lines, linesOf } from "./lines.ts";
import { latestText, lookedUp, mentionsIn } from "./mentions.ts";
import type { Requests } from "./record.ts";
import type { Question, Router } from "./router.ts";
import { filesIn, type GroupName, goneWords, isDone, isNothing, legWith, type Message, questionOf, type Request, sentText, stageOf } from "./shapes.ts";
import { talksOf } from "./talks.ts";
import { undoingOf } from "./undoing.ts";

const TRIES_AGAIN_MS = 5 * 60_000;
/** How many requests before a message the model is told of. */
const LATEST = 6;
const MENTIONED_MAX = 4000;
/** After so many groups that sent a request back, the Owner is asked. */
const TRIED_MOST = 2;
/** An engine tells of every streamed word; what became of its requests is read this long after the first of it. */
const READS_AFTER_MS = 300;
/** How long the Owner's press waits for a group that is not done with a request; it goes on by itself after that. */
const ANSWERS_AFTER_MS = 10_000;

export type DeskOptions = {
  record: Requests;
  router: Router;
  /** Finds the First Mate's own answers. */
  answerer: Answerer;
  delivery: Delivery;
  /** Pomade's groups as they are now. */
  groups: () => Promise<GroupList>;
  knows: (groups: GroupList) => Promise<Knowledge>;
  /** What waits on the Owner (`waitingOn`). */
  waiting: () => ReadonlySet<string>;
  changed: () => void;
  say: (words: string) => void;
  now?: () => number;
  triesAgainMs?: number;
  readsAfterMs?: number;
  answersAfterMs?: number;
};

type Refused = { status: "refused"; reason: string };
export type Desk = {
  /** The Owner's message, new or in a conversation; it is kept with its files once this answers. */
  send: (text: string, conversation?: string, files?: readonly SentFile[]) => { status: "done"; message: string } | Refused;
  /** The Owner names the group, for a request or for a whole message that is not sorted yet. One that another group has is called back first. */
  pick: (id: string, group: GroupName, stopWork?: boolean) => Promise<Exclude<PickAnswer, { status: "missing" }>>;
  /** The Owner adds files in place of those that are gone, and the request goes to the group it was for. `now`: that group as Pomade has it. */
  addFiles: (request: string, files: readonly SentFile[], now: (groupId: string) => GroupName | undefined) => DoneAnswer;
  /** The Owner takes a request back, or a whole message that is not sorted yet. */
  callBack: (id: string, stopWork?: boolean) => Promise<CallBackAnswer>;
  /** A request becomes a conversation or the other way round, or the Owner says which of the two a message is. */
  switchTo: (id: string, to: SwitchTo, stopWork?: boolean) => Promise<SwitchAnswer>;
  /** The Owner wants a request written that follows from the conversation. */
  draft: (conversation: string) => DoneAnswer;
  /** The Owner sends the draft as they left it. `files`: the ids of the conversation's that go along; without it all do. */
  sendDraft: (conversation: string, draft: string, text: string, group: GroupName, files?: readonly string[]) => Exclude<SendDraftAnswer, { status: "missing" }>;
  dropDraft: (conversation: string) => DoneAnswer;
  /** The leader sent the request back. */
  sentBack: (askId: string, reason: string) => void;
  /** Something happened in this group: what waits for it may go, and what is there may have come further. */
  heard: (groupId: string) => void;
  /** Goes on with all that is open: at the start, and when what it waits for may be there. */
  look: () => void;
  /** These are Pomade's groups now: what was on its way to one that is gone comes back to the Owner. */
  groupsAre: (groups: readonly GroupName[]) => void;
  lines: Lines;
  /** Why nothing can be sorted or answered now. */
  hindrance: () => string | undefined;
  /** Ends a run at once; what it was for is done at the next start. */
  stop: () => void;
};

const refused = (reason: string): Refused => ({ status: "refused", reason });
const IS_GONE = "This request is not there any more.";
const NOTHING_LEFT = "Nothing is left of this request. Add its files again.";
const NO_TALK = "This conversation is not there any more.";
const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
/** Why the Owner's words can't go with these files; undefined when they can. */
const unfit = (text: string, files: readonly { size: number }[]): string | undefined => (!fitTogether(files) ? `One message takes ${FILE_BYTES / 1024 / 1024} MB of files. Leave some out.` : text.trim() === "" && files.length === 0 ? "Write something first." : text.length > TEXT_MAX ? `The message is over ${TEXT_MAX.toLocaleString("en-US")} characters.` : undefined);
const goesOnAs = ({ became }: Request): Refused | undefined => (became ? refused(`It goes on as the conversation C-${became.number}.`) : undefined);

type Tried = { group: string; name: string; said: string };
const triedOf = ({ legs }: Request): Tried[] => legs.flatMap(({ state, group, groupName, reason }) => (state === "back" ? [{ group, name: groupName, said: reason ?? "" }] : []));
/** The groups the Owner took it from are no choice for the First Mate either. */
const takenFrom = ({ legs }: Request): Tried[] => legs.flatMap(({ state, group, groupName }) => (state === "called-back" || state === "calling-back" ? [{ group, name: groupName, said: "The captain took it back from this group." }] : []));

export function deskOf({ record, router, answerer, delivery, groups, knows, waiting, changed, say, now = Date.now, triesAgainMs = TRIES_AGAIN_MS, readsAfterMs = READS_AFTER_MS, answersAfterMs = ANSWERS_AFTER_MS }: DeskOptions): Desk {
  const stopping = new AbortController();
  const { signal } = stopping;
  const hasStopped = (): boolean => signal.aborted;

  const handing = handingOf({ record, delivery, signal, startedAt: now(), changed, say });
  const following = followingOf({ record, delivery, signal, now, say });
  const talks = talksOf({ record, answerer, groups, knows });
  const goesNow = (): void => {
    handing.now();
    look();
  };
  const undoing = undoingOf({ record, delivery, handing, signal, follow: following.read, wentOn: goesNow, say, readsAfterMs, answersAfterMs });

  const questions = (): Question[] =>
    record.requests().flatMap((request) => {
      const asked = questionOf(request);
      return asked ? [{ id: request.id, words: saidWith(request.words, request.files), likely: asked.likely, why: asked.why }] : [];
    });
  const mentionedIn = (text: string): string => lookedUp(record, mentionsIn(text), MENTIONED_MAX);

  /** Why no run is possible now; undefined once it is sorted. */
  const sort = async ({ id, text, files = [] }: Message): Promise<string | undefined> => {
    const knowledge = await knows(await groups());
    const end = await router.sort({ message: text, files, knows: knowledge, latest: latestText(record.requests().slice(-LATEST)), questions: questions(), mentioned: mentionedIn(text) }, signal);
    if (!end.ok) return end.why;
    if (!signal.aborted) record.sorted(id, end.sorted);
    return undefined;
  };
  const lookFurther = async (request: Request): Promise<string | undefined> => {
    const tried = triedOf(request);
    const isLookedFor = (): boolean => {
      const present = record.request(request.id);
      return present !== undefined && stageOf(present) === "looking";
    };
    if (new Set(tried.map(({ group }) => group)).size >= TRIED_MOST) {
      record.goesOn(request.id, { asks: { likely: [], why: `${tried.map(({ name }) => name).join(" and ")} sent it back.` } });
      return undefined;
    }
    const words = sentText(request);
    const end = await router.again({ words, files: request.files ?? [], knows: await knows(await groups()), mentioned: mentionedIn(words), tried: [...tried, ...takenFrom(request)] }, signal);
    if (!end.ok) return end.why;
    // The Owner may have chosen meanwhile.
    if (!signal.aborted && isLookedFor()) record.goesOn(request.id, end.to ? { to: end.to, by: "first-mate" } : { asks: { likely: end.likely, why: end.why } }, { costUsd: end.costUsd });
    return undefined;
  };

  const reading = new Map<string, NodeJS.Timeout>();
  const nextToSort = (): Message | undefined => record.messages().find(({ stage }) => stage === "sorting" || stage === "waits");
  const nextToFind = (): Request | undefined => record.requests().find((request) => stageOf(request) === "looking");

  /** What the Owner wrote comes to a group or a conversation here. */
  const sorting = laneOf({
    async round() {
      while (!hasStopped()) {
        await handing.all();
        following.read();
        // One that came back was written before any that is still to be sorted.
        const request = nextToFind();
        const message = request ? undefined : nextToSort();
        if (!request && !message) return undefined;
        const why = request ? await lookFurther(request) : message && (await sort(message));
        if (why === undefined) {
          replying.look();
          continue;
        }
        if (!hasStopped()) for (const { id } of record.messages()) record.waits(id, why);
        return why;
      }
      return undefined;
    },
    signal,
    changed,
    say,
  });
  /** Its replies can take minutes, and no message to a group waits for one. */
  const replying = laneOf({
    async round() {
      for (let talk = talks.next(); talk && !hasStopped(); talk = talks.next()) {
        const why = await talks.answer(talk, signal);
        if (why !== undefined) return why;
      }
      return undefined;
    },
    signal,
    changed,
    say,
  });
  function look(): void {
    if (hasStopped()) return;
    undoing.all();
    sorting.look();
    replying.look();
  }
  const timer = setInterval(look, triesAgainMs);
  timer.unref();

  /** The Owner's press; a write that failed changed nothing, and they hear why. */
  const kept = <T>(press: () => T): T | Refused => {
    try {
      return press();
    } catch (error) {
      return refused(`It was not kept: ${reasonOf(error)}`);
    }
  };
  const keptLater = async <T>(press: () => Promise<T>): Promise<T | Refused> => {
    try {
      return await press();
    } catch (error) {
      return refused(`It was not kept: ${reasonOf(error)}`);
    }
  };
  /** One that is no request or conversation yet. */
  const unsorted = (id: string): Message | undefined => record.messages().find((each) => each.id === id && each.stage !== "replied");

  return {
    send: (text, conversation, files = []) =>
      kept(() => {
        const why = unfit(text, files.map(({ bytes }) => ({ size: bytes.length })));
        if (why !== undefined) return refused(why);
        const id = conversation === undefined ? record.add(text, files).id : record.talks(conversation, text, files);
        if (id === undefined) return refused(NO_TALK);
        look();
        return { status: "done", message: id };
      }),
    pick: (id, group, stopWork = false) =>
      keptLater(async () => {
        const request = record.request(id);
        const leg = request && legWith(request);
        if (unsorted(id)) record.decides(id, { goes: { to: group, by: "owner" } });
        else if (!request) return refused(IS_GONE);
        else if (leg) {
          if (leg.group === group.id && leg.state !== "calling-back") return refused("It is with this group already.");
          const end = await undoing.takeFrom(leg, stopWork, { to: group });
          if (end.status === "asks" || end.status === "refused") return end;
          return { status: "done", ...(end.status === "called-back" && end.left.length > 0 ? { left: end.left } : {}) };
        } else {
          const other = goesOnAs(request);
          if (other) return other;
          if (isNothing(request)) return refused(NOTHING_LEFT);
          record.goesOn(id, { to: group, by: "owner" });
        }
        goesNow();
        return { status: "done" };
      }),
    addFiles: (id, files, now) =>
      kept(() => {
        const request = record.request(id);
        const gone = request && questionOf(request)?.gone;
        if (!request) return refused(IS_GONE);
        if (!gone) return refused("This request waits for no file any more.");
        if (files.length === 0) return refused("Choose a file first.");
        const why = unfit(request.words, [...(request.files ?? []), ...files.map(({ bytes }) => ({ size: bytes.length }))]);
        if (why !== undefined) return refused(why);
        // One of another name stands for any that is missing.
        const others = files.filter(({ name }) => !gone.names.includes(name)).length;
        const missing = gone.names.filter((name) => files.every((each) => each.name !== name)).slice(others);
        const to = now(gone.to.id);
        record.gets(id, files, missing.length > 0 ? { asks: { likely: [gone.to.id], why: goneWords(missing, gone.to.name, false), gone: { ...gone, names: missing } } } : to ? { to, by: "owner" } : { asks: { likely: [], why: `The group ${gone.to.name} is gone.` } });
        goesNow();
        return { status: "done" };
      }),
    callBack: (id, stopWork = false) =>
      keptLater(async () => {
        const request = record.request(id);
        const leg = request && legWith(request);
        if (leg) return undoing.takeFrom(leg, stopWork);
        if (request && stageOf(request) === "called-back") return { status: "called-back", left: request.legs.at(-1)?.left ?? [] };
        if (!request && !unsorted(id)) return refused(IS_GONE);
        record.closes(id);
        return { status: "called-back", left: [] };
      }),
    switchTo: (id, to, stopWork = false) =>
      keptLater(async (): Promise<SwitchAnswer> => {
        const done = (now: { id: string } | undefined, left: string[] = []): SwitchAnswer => {
          look();
          return now ? { status: "done", id: now.id, ...(left.length > 0 ? { left } : {}) } : refused(IS_GONE);
        };
        if (unsorted(id)) return done(record.decides(id, to === "conversation" ? to : {}));
        const conversation = record.conversation(id);
        if (conversation) {
          if (to === "conversation") return done(conversation);
          if (record.requests().some(({ from }) => from?.id === id)) return refused("A request came from this conversation already.");
          if (conversation.talks.length > 1) return refused("You wrote more than one message in it. Have a request drafted instead.");
          return done(record.becomesRequest(id));
        }
        const request = record.request(id);
        if (!request) return refused(IS_GONE);
        if (to === "request") return goesOnAs(request) ?? done(request);
        if (isNothing(request)) return refused(NOTHING_LEFT);
        const leg = legWith(request);
        if (!leg) return done(record.becomesConversation(id));
        const end = await undoing.takeFrom(leg, stopWork, {});
        if (end.status !== "called-back") return end;
        const { became } = record.request(id) ?? {};
        // The Owner pressed something else meanwhile.
        return became ? done(became, end.left) : refused("It was called back, and no conversation began.");
      }),
    draft: (conversation) =>
      kept(() => {
        if (!record.conversation(conversation)) return refused(NO_TALK);
        record.wantsDraft(conversation);
        look();
        return { status: "done" };
      }),
    sendDraft: (conversation, draft, text, group, chosen) =>
      kept(() => {
        const own = record.conversation(conversation);
        // One that was sent already is only named again, whatever is given with it.
        const all = own?.draft?.id === draft ? filesIn(own) : undefined;
        if (all && chosen?.some((id) => all.every((file) => file.id !== id))) return refused("A file of this draft is not there any more.");
        const files = (all ?? []).filter(({ id }) => chosen?.includes(id) ?? true);
        const why = all && unfit(text, files);
        if (why !== undefined) return refused(why);
        const request = record.sendsDraft(conversation, draft, text.trim(), group, files);
        if (!request) return refused("This draft is not there any more.");
        goesNow();
        return { status: "done", request: request.id };
      }),
    dropDraft: (conversation) =>
      kept(() => {
        record.dropsDraft(conversation);
        return { status: "done" };
      }),
    sentBack(askId, reason) {
      const leg = record.requests().flatMap(({ legs }) => legs).find((each) => each.askId === askId);
      // The Owner was quicker.
      if (leg?.state === "calling-back" || leg?.state === "called-back") return;
      record.leg(askId, { state: "back", reason });
      handing.forget(askId);
      look();
    },
    heard(groupId) {
      const isSending = (): boolean => record.requests().some(({ legs }) => legs.at(-1)?.state === "sending" && legs.at(-1)?.group === groupId);
      if (signal.aborted || reading.has(groupId) || (!isSending() && !following.has(groupId))) return;
      const read = async (): Promise<void> => {
        reading.delete(groupId);
        if (isSending()) await handing.all();
        if (!hasStopped()) following.read(groupId);
      };
      reading.set(groupId, setTimeout(() => void read().catch((error: unknown) => say(`what became of a request was not read: ${String(error)}`)), readsAfterMs));
    },
    look,
    groupsAre(present) {
      const here = new Set(present.map(({ id }) => id));
      for (const request of record.requests()) {
        for (const { askId, state, group, groupName, tasks = [] } of request.legs)
          if (state === "calling-back" && !here.has(group)) record.calledBack(askId, tasks.some(({ began }) => began) ? [`The group ${groupName} is gone, so nothing was stopped there.`] : []);
        const last = record.request(request.id)?.legs.at(-1);
        if (!last || here.has(last.group)) continue;
        const why = `The group ${last.groupName} is gone.`;
        // Nobody will ever tell how its work ends.
        if (last.state === "taken" && !isDone(last)) record.calledBack(last.askId, [why]);
        if (last.state !== "sending" && last.state !== "there") continue;
        record.goesOn(request.id, { asks: { likely: [], why } }, { ends: why });
        handing.forget(last.askId);
      }
      look();
    },
    lines: linesOf({ record, waits: handing.waits, waiting }),
    hindrance: () => sorting.hindrance() ?? replying.hindrance(),
    stop() {
      clearInterval(timer);
      for (const timeout of reading.values()) clearTimeout(timeout);
      stopping.abort();
    },
  };
}
