// The First Mate at work: takes the Owner's messages, has them sorted one at a time in the order they were written, hands
// each request over to its group, and has what is for the First Mate itself answered. All it needs to go on after a stop is in the record. What it cannot do now it
// tries again: when the account or an engine is another than it was, and by itself every few minutes.

import type { GroupList } from "../../groups/api.ts";
import type { CallBackAnswer, MessageLine, PickAnswer } from "../../firstMate/api.ts";
import type { Answerer } from "./answer.ts";
import type { Delivery } from "./delivery.ts";
import type { Knowledge } from "./knows.ts";
import { leftOf, stopsOf } from "./left.ts";
import { type GroupName, isUnanswered, type Leg, type LegTask, type Message, messageLines, type Request, type Requests, sentText, stateOf } from "./record.ts";
import type { Earlier, Question, Router } from "./router.ts";

/** The most the engine takes in one message (`CONVERSE_TEXT_MAX_CHARS`). */
const TEXT_MAX = 20_000;
const TRIES_AGAIN_MS = 5 * 60_000;
/** How many messages before this one the model is told of. */
const EARLIER = 6;
/** After so many groups that sent a request back, the Owner is asked. */
const TRIED_MOST = 2;
/** An engine tells of every streamed word; what became of its requests is read this long after the first of it. */
const READS_AFTER_MS = 300;
/** A leader may begin a task for a request well after the turn that read it: with the Owner's answer on a card. */
const READ_FOR_MS = 24 * 60 * 60_000;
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
  changed: () => void;
  say: (words: string) => void;
  now?: () => number;
  triesAgainMs?: number;
  readsAfterMs?: number;
  answersAfterMs?: number;
};

export type Desk = {
  /** The Owner's message; it is kept once this answers. */
  send: (text: string) => { status: "done"; message: string } | { status: "refused"; reason: string };
  /** The Owner names the group, for a request or for a whole message that is not sorted yet. One that another group has is called back first. */
  pick: (id: string, group: GroupName, stopWork?: boolean) => Promise<Exclude<PickAnswer, { status: "missing" }>>;
  /** The Owner takes a request back, or a whole message that is not sorted yet. */
  callBack: (id: string, stopWork?: boolean) => Promise<CallBackAnswer>;
  /** The leader sent the request back. */
  sentBack: (askId: string, reason: string) => void;
  /** Something happened in this group: what waits for it may go, and what is there may have come further. */
  heard: (groupId: string) => void;
  /** Goes on with all that is open: at the start, and when what it waits for may be there. */
  look: () => void;
  /** These are Pomade's groups now: what was on its way to one that is gone comes back to the Owner. */
  groupsAre: (groups: readonly GroupName[]) => void;
  lines: () => MessageLine[];
  /** Why nothing can be sorted now. */
  hindrance: () => string | undefined;
  /** Ends a run at once; what it was for is sorted at the next start. */
  stop: () => void;
};

const IS_GONE = "This request is not there any more.";
type Tried = { group: string; name: string; said: string };
const triedOf = ({ legs }: Request): Tried[] => legs.flatMap(({ state, group, groupName, reason }) => (state === "back" ? [{ group, name: groupName, said: reason ?? "" }] : []));
/** The groups the Owner took it from are no choice for the First Mate either. */
const takenFrom = ({ legs }: Request): Tried[] => legs.flatMap(({ state, group, groupName }) => (state === "called-back" || state === "calling-back" ? [{ group, name: groupName, said: "The captain took it back from this group." }] : []));

/** The leg by which a group has it, or is giving it back. */
const legWith = ({ ask, calledBack, legs }: Request): Leg | undefined => (ask || calledBack !== undefined ? undefined : legs.slice(-1).find(({ state }) => state !== "back" && state !== "called-back"));

export function deskOf({ record, router, answerer, delivery, groups, knows, changed, say, now = Date.now, triesAgainMs = TRIES_AGAIN_MS, readsAfterMs = READS_AFTER_MS, answersAfterMs = ANSWERS_AFTER_MS }: DeskOptions): Desk {
  const startedAt = now();
  const stopping = new AbortController();
  const { signal } = stopping;
  const hasStopped = (): boolean => signal.aborted;
  let hindrance: string | undefined;
  /** Why a leg has not reached its leader, by its `askId`. */
  const waits = new Map<string, string>();
  let working: Promise<void> | undefined;
  let isDue = false;

  const earlierThan = (message: Message): Earlier[] => {
    const all = record.messages();
    return all.slice(0, all.findIndex(({ id }) => id === message.id)).slice(-EARLIER).map(({ id, text, reply }) => ({
      text,
      ...(reply === undefined ? {} : { reply }),
      parts: record.requests().flatMap((request) => {
        if (request.message !== id) return [];
        const last = request.legs.at(-1);
        return [{ words: request.words, state: stateOf(request), ...(last && last.state !== "back" ? { to: last.groupName } : {}) }];
      }),
    }));
  };
  const questions = (): Question[] => record.requests().flatMap(({ id, words, ask }) => (ask ? [{ id, words, likely: ask.likely, why: ask.why }] : []));

  /** Why no run is possible now; undefined once it is sorted. */
  const sort = async (message: Message): Promise<string | undefined> => {
    const knowledge = await knows(await groups());
    const end = await router.sort({ message: message.text, knows: knowledge, earlier: earlierThan(message), questions: questions() }, signal);
    if (!end.ok) return end.why;
    if (!signal.aborted) record.sorted(message.id, end.sorted);
    return undefined;
  };
  /** The same, for an answer of its own. */
  const answer = async (message: Message): Promise<string | undefined> => {
    const list = await groups();
    const end = await answerer.answer({ words: message.toMe ?? [], changes: message.changes ?? [], knows: await knows(list), earlier: earlierThan(message), groups: list.groups }, signal);
    if (!end.ok) return end.why;
    if (!signal.aborted) record.answered(message.id, end.answer);
    return undefined;
  };
  const lookFurther = async (request: Request): Promise<string | undefined> => {
    const tried = triedOf(request);
    const isLookedFor = (): boolean => {
      const present = record.request(request.id);
      return present !== undefined && stateOf(present) === "looking";
    };
    if (new Set(tried.map(({ group }) => group)).size >= TRIED_MOST) {
      record.goesOn(request.id, { asks: { likely: [], why: `${tried.map(({ name }) => name).join(" and ")} sent it back.` } });
      return undefined;
    }
    const end = await router.again({ words: sentText(request), knows: await knows(await groups()), tried: [...tried, ...takenFrom(request)] }, signal);
    if (!end.ok) return end.why;
    // The Owner may have chosen meanwhile.
    if (!signal.aborted && isLookedFor()) record.goesOn(request.id, end.to ? { to: end.to, by: "first-mate" } : { asks: { likely: end.likely, why: end.why } }, { costUsd: end.costUsd });
    return undefined;
  };

  /** Those an engine is being handed this moment. */
  const onItsWay = new Map<string, Promise<unknown>>();
  /** What is `sending`, the oldest first. Behind one that waits, the others to the same group wait too: a leader hears the Owner in the order they wrote. */
  const handOver = async (): Promise<void> => {
    const legs = record.requests().flatMap((request) => request.legs.flatMap((leg) => (leg.state === "sending" ? [{ request, leg }] : [])));
    const blocked = new Map<string, string>();
    /** The Owner's last word on where it goes, or on it at all. */
    const isLeft = ({ request, leg }: (typeof legs)[number]): boolean => (leg.by === "owner" ? leg.at : (record.messages().find(({ id }) => id === request.message)?.at ?? leg.at)) < startedAt;
    const writtenTo = new Set(legs.filter((each) => !isLeft(each)).map(({ leg }) => leg.group));
    const presentLeg = (id: string, askId: string): Request["legs"][number] | undefined => record.request(id)?.legs.find((each) => each.askId === askId);
    for (const { request, leg } of legs.sort((a, b) => a.leg.at - b.leg.at)) {
      if (signal.aborted) return;
      // It may have come back while those before it were handed over.
      if (presentLeg(request.id, leg.askId)?.state !== "sending") continue;
      let why = blocked.get(leg.group);
      if (why === undefined) {
        try {
          const handing = delivery.handOver({ askId: leg.askId, group: { id: leg.group, name: leg.groupName }, text: sentText(request), isLeft: !writtenTo.has(leg.group) });
          onItsWay.set(leg.askId, handing);
          const end = await handing.finally(() => onItsWay.delete(leg.askId));
          // It may have moved on by itself meanwhile: the leader can be quicker than this answer.
          if (end === "there" && presentLeg(request.id, leg.askId)?.state === "sending") record.leg(leg.askId, { state: "there" });
          if (end !== "there") why = end.waits;
        } catch (error) {
          why = `It could not be handed over: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
      if (why === undefined) waits.delete(leg.askId);
      else {
        blocked.set(leg.group, why);
        if (waits.get(leg.askId) !== why) {
          waits.set(leg.askId, why);
          changed();
        }
      }
    }
  };

  /** One round after the other, and none waits for a run of the model: what the Owner chose goes at once. */
  let handing: Promise<void> = Promise.resolve();
  const handAll = (): Promise<void> => (handing = handing.then(handOver, handOver));

  const handNow = (): void => void handAll().catch((error: unknown) => say(`a request was not handed over: ${String(error)}`));

  const legNow = (askId: string): Leg | undefined => record.requests().flatMap(({ legs }) => legs).find((each) => each.askId === askId);
  /**
   * Goes on with a leg that is `calling-back` until it has ended, or its engine is away. Each round does all steps again: the leader is told,
   * the tasks are closed, and what became of them is read. The last round comes after the leader's turn, which may have begun one more.
   */
  const undo = async (askId: string): Promise<void> => {
    await onItsWay.get(askId)?.catch(() => undefined);
    for (;;) {
      const leg = legNow(askId);
      if (hasStopped() || leg?.state !== "calling-back") return;
      const undone = await delivery.callBack(askId, leg.group, leg.stopWork === true);
      // Without an engine it goes on at its start.
      if (hasStopped() || !undone) return;
      const { isOver, tasks } = undone;
      // The Owner may have allowed it while this round ran.
      if (isOver && !leg.stopWork && legNow(askId)?.stopWork) continue;
      if (isOver && !leg.stopWork && stopsOf(tasks).length > 0) return record.staysWith(askId, tasks.map(({ id, key, title, is }) => ({ id, key, title, began: is !== "before" })));
      if (isOver) {
        record.calledBack(askId, leftOf(tasks));
        return handNow();
      }
      await new Promise((resolve) => setTimeout(resolve, readsAfterMs));
    }
  };
  const undoing = new Map<string, Promise<void>>();
  /** One at a time for each leg, so that a second press hears what the first one does. */
  const undoOnce = (askId: string): Promise<void> => {
    const running = undoing.get(askId);
    if (running) return running;
    const run = undo(askId)
      .catch((error: unknown) => say(`a request was not called back yet: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => undoing.delete(askId));
    undoing.set(askId, run);
    return run;
  };
  const undoAll = (): void => {
    for (const { legs } of record.requests()) for (const { askId, state } of legs) if (state === "calling-back") void undoOnce(askId);
  };

  /** Calls the request back from the group that has it; `next` is where it goes then. */
  const takeFrom = async ({ askId, group }: Leg, stopWork: boolean, next?: GroupName): Promise<CallBackAnswer> => {
    // While its engine is away, the record says what it knew last.
    const stops = (): ReturnType<typeof stopsOf> => {
      const found = delivery.tasksOf(askId, group);
      return found ? stopsOf(found) : (legNow(askId)?.tasks ?? []).flatMap(({ id, key, title, began }) => (began ? [{ id, key, title }] : []));
    };
    const asks = (): CallBackAnswer | undefined => {
      const found = stops();
      return found.length > 0 && !stopWork && !legNow(askId)?.stopWork ? { status: "asks", tasks: found } : undefined;
    };
    const asked = asks();
    if (asked) return asked;
    record.callsBack(askId, { stopWork, ...(next ? { next } : {}) });
    waits.delete(askId);
    let timer: NodeJS.Timeout | undefined;
    const isLong = await Promise.race([undoOnce(askId).then(() => false), new Promise<true>((resolve) => (timer = setTimeout(() => resolve(true), answersAfterMs)))]);
    clearTimeout(timer);
    const leg = legNow(askId);
    if (leg?.state === "called-back") return { status: "called-back", left: leg.left ?? [] };
    if (leg?.unsent && !isLong && delivery.tasksOf(askId, group) === undefined) {
      // Its group has not begun with it. What a stop may have left there is taken out when the engine starts.
      record.sendsNext(askId);
      handNow();
      return { status: "called-back", left: [] };
    }
    // The leader began a task as the Owner pressed.
    const late = asks();
    if (late) return late;
    return { status: "calling-back" };
  };
  const notKept = (error: unknown): { status: "refused"; reason: string } => ({ status: "refused", reason: `It was not kept: ${error instanceof Error ? error.message : String(error)}` });

  /** The legs that are with their leader and may come further. */
  const withLeaders = (groupId?: string): Request["legs"] =>
    record.requests().flatMap(({ legs }) => {
      const last = legs.at(-1);
      return last && (groupId === undefined || last.group === groupId) && (last.state === "there" || (last.state === "taken" && last.at > now() - READ_FOR_MS)) ? [last] : [];
    });
  /** Reads what became of them; the engine knows it, so no leader has to say that it took one. */
  const follow = (groupId?: string): void => {
    for (const { askId, group, state, tasks = [] } of withLeaders(groupId)) {
      const became = delivery.became(askId, group);
      if (became === undefined) continue;
      if (became === "gone") {
        if (state === "there") record.leg(askId, { state: "called-back" });
        continue;
      }
      const now = became.tasks.map(({ id, key, title, began }): LegTask => ({ id, key, title, began }));
      const isOver = became.state === "ended" || became.state === "failed";
      if (JSON.stringify(now) !== JSON.stringify(tasks)) record.leg(askId, { state: "taken", tasks: now });
      else if (state === "there" && isOver) record.leg(askId, { state: "taken" });
    }
  };
  const reading = new Map<string, NodeJS.Timeout>();

  const nextToSort = (): Message | undefined => record.messages().find(({ stage }) => stage !== "sorted");
  const nextToAnswer = (): Message | undefined => record.messages().find(isUnanswered);
  const nextToFind = (): Request | undefined => record.requests().find((request) => stateOf(request) === "looking");

  /** Goes on until nothing is left, or no run is possible: why. */
  const round = async (): Promise<string | undefined> => {
    while (!signal.aborted) {
      await handAll();
      follow();
      // One that came back was written before any that is still to be sorted.
      const request = nextToFind();
      const message = request ? undefined : nextToSort();
      // What is for a group goes before the First Mate's own answers.
      const asked = request || message ? undefined : nextToAnswer();
      if (!request && !message && !asked) return undefined;
      const why = request ? await lookFurther(request) : message ? await sort(message) : asked && (await answer(asked));
      if (why !== undefined) return why;
    }
    return undefined;
  };
  const work = async (): Promise<void> => {
    while (isDue && !signal.aborted) {
      isDue = false;
      const why = await round();
      if (hasStopped()) return;
      if (why !== undefined) for (const { id, stage } of record.messages()) if (stage !== "sorted") record.waits(id, why);
      if (why !== hindrance) {
        hindrance = why;
        changed();
      }
    }
  };
  const look = (): void => {
    if (signal.aborted) return;
    undoAll();
    isDue = true;
    working ??= work()
      .catch((error: unknown) => {
        // Pomade is away, or the record could not be written: all of it is as it was, and is tried again.
        say(`the First Mate stopped short: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        working = undefined;
        // Asked for after the last round began to end.
        if (isDue && !signal.aborted) setTimeout(look, 0);
      });
  };
  const timer = setInterval(look, triesAgainMs);
  timer.unref();

  return {
    send(given) {
      if (given.trim() === "") return { status: "refused", reason: "Write something first." };
      if (given.length > TEXT_MAX) return { status: "refused", reason: `The message is over ${TEXT_MAX.toLocaleString("en-US")} characters.` };
      let message: Message;
      try {
        message = record.add(given);
      } catch (error) {
        return { status: "refused", reason: `The message was not kept: ${error instanceof Error ? error.message : String(error)}` };
      }
      look();
      return { status: "done", message: message.id };
    },
    async pick(id, group, stopWork = false) {
      const message = record.messages().find((each) => each.id === id);
      const request = record.request(id);
      const leg = request && legWith(request);
      try {
        if (message && message.stage !== "sorted") {
          record.sorted(id, { requests: [{ words: message.text.trim(), goes: { to: group, by: "owner" } }], answers: [], costUsd: 0 });
        } else if (!request) return { status: "refused", reason: IS_GONE };
        else if (leg) {
          if (leg.group === group.id && leg.state !== "calling-back") return { status: "refused", reason: "It is with this group already." };
          const end = await takeFrom(leg, stopWork, group);
          if (end.status === "asks" || end.status === "refused") return end;
          return { status: "done", ...(end.status === "called-back" && end.left.length > 0 ? { left: end.left } : {}) };
        } else record.goesOn(id, { to: group, by: "owner" });
      } catch (error) {
        return notKept(error);
      }
      handNow();
      look();
      return { status: "done" };
    },
    async callBack(id, stopWork = false) {
      const request = record.request(id);
      const leg = request && legWith(request);
      try {
        if (leg) return await takeFrom(leg, stopWork);
        if (request && stateOf(request) === "called-back") return { status: "called-back", left: request.legs.at(-1)?.left ?? [] };
        if (!request && !record.messages().some((each) => each.id === id && each.stage !== "sorted")) return { status: "refused", reason: IS_GONE };
        record.closes(id);
        return { status: "called-back", left: [] };
      } catch (error) {
        return notKept(error);
      }
    },
    sentBack(askId, reason) {
      // The Owner was quicker.
      if (["calling-back", "called-back"].includes(legNow(askId)?.state ?? "")) return;
      record.leg(askId, { state: "back", reason });
      waits.delete(askId);
      look();
    },
    heard(groupId) {
      const isSending = (): boolean => record.requests().some(({ legs }) => legs.at(-1)?.state === "sending" && legs.at(-1)?.group === groupId);
      if (signal.aborted || reading.has(groupId) || (!isSending() && withLeaders(groupId).length === 0)) return;
      const read = async (): Promise<void> => {
        reading.delete(groupId);
        if (isSending()) await handAll();
        if (!hasStopped()) follow(groupId);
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
        if (!last || here.has(last.group) || (last.state !== "sending" && last.state !== "there")) continue;
        const why = `The group ${last.groupName} is gone.`;
        record.goesOn(request.id, { asks: { likely: [], why } }, { ends: why });
        waits.delete(last.askId);
      }
      look();
    },
    lines: () => messageLines(record, now(), (askId) => waits.get(askId)),
    hindrance: () => hindrance,
    stop() {
      clearInterval(timer);
      for (const timeout of reading.values()) clearTimeout(timeout);
      stopping.abort();
    },
  };
}
