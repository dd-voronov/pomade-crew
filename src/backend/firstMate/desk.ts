// The First Mate at work: takes the Owner's messages, has them sorted one at a time in the order they were written, and
// hands each request over to its group. All it needs to go on after a stop is in the record. What it cannot do now it
// tries again: when the account or an engine is another than it was, and by itself every few minutes.

import type { GroupList } from "../../groups/api.ts";
import type { MessageLine } from "../../firstMate/api.ts";
import type { Delivery } from "./delivery.ts";
import type { Knowledge } from "./knows.ts";
import { type GroupName, type Message, messageLines, type Request, type Requests, sentText, stateOf } from "./record.ts";
import type { Earlier, Question, Router } from "./router.ts";

/** The most the engine takes in one message (`CONVERSE_TEXT_MAX_CHARS`). */
const TEXT_MAX = 20_000;
const TRIES_AGAIN_MS = 5 * 60_000;
/** How many messages before this one the model is told of. */
const EARLIER = 6;
/** After so many groups that sent a request back, the Owner is asked. */
const TRIED_MOST = 2;

export type DeskOptions = {
  record: Requests;
  router: Router;
  delivery: Delivery;
  /** Pomade's groups as they are now. */
  groups: () => Promise<GroupList>;
  knows: (groups: GroupList) => Promise<Knowledge>;
  changed: () => void;
  say: (words: string) => void;
  now?: () => number;
  triesAgainMs?: number;
};

export type Desk = {
  /** The Owner's message; it is kept once this answers. */
  send: (text: string) => { status: "done"; message: string } | { status: "refused"; reason: string };
  /** The Owner names the group, for a request that it is asked about or looked for, or for a whole message that is not sorted yet. */
  pick: (id: string, group: GroupName) => { status: "done" } | { status: "refused"; reason: string };
  /** The leader sent the request back. */
  sentBack: (askId: string, reason: string) => void;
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

const triedOf = ({ legs }: Request): { group: string; name: string; said: string }[] => legs.flatMap(({ state, group, groupName, reason }) => (state === "back" ? [{ group, name: groupName, said: reason ?? "" }] : []));

export function deskOf({ record, router, delivery, groups, knows, changed, say, now = Date.now, triesAgainMs = TRIES_AGAIN_MS }: DeskOptions): Desk {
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
    const end = await router.again({ words: sentText(request), knows: await knows(await groups()), tried }, signal);
    if (!end.ok) return end.why;
    // The Owner may have chosen meanwhile.
    if (!signal.aborted && isLookedFor()) record.goesOn(request.id, end.to ? { to: end.to, by: "first-mate" } : { asks: { likely: end.likely, why: end.why } }, { costUsd: end.costUsd });
    return undefined;
  };

  /** What is `sending`, the oldest first. Behind one that waits, the others to the same group wait too: a leader hears the Owner in the order they wrote. */
  const handOver = async (): Promise<void> => {
    const legs = record.requests().flatMap((request) => request.legs.flatMap((leg) => (leg.state === "sending" ? [{ request, leg }] : [])));
    const blocked = new Map<string, string>();
    for (const { request, leg } of legs.sort((a, b) => a.leg.at - b.leg.at)) {
      if (signal.aborted) return;
      let why = blocked.get(leg.group);
      if (why === undefined) {
        try {
          const end = await delivery.handOver({ askId: leg.askId, group: { id: leg.group, name: leg.groupName }, text: sentText(request) });
          // It may have moved on by itself meanwhile: the leader can be quicker than this answer.
          const present = record.request(request.id)?.legs.find(({ askId }) => askId === leg.askId);
          if (end === "there" && present?.state === "sending") record.leg(leg.askId, { state: "there" });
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

  const nextToSort = (): Message | undefined => record.messages().find(({ stage }) => stage !== "sorted");
  const nextToFind = (): Request | undefined => record.requests().find((request) => stateOf(request) === "looking");

  /** Goes on until nothing is left, or no run is possible: why. */
  const round = async (): Promise<string | undefined> => {
    while (!signal.aborted) {
      await handAll();
      // One that came back was written before any that is still to be sorted.
      const request = nextToFind();
      const message = request ? undefined : nextToSort();
      if (!request && !message) return undefined;
      const why = request ? await lookFurther(request) : message && (await sort(message));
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
    pick(id, group) {
      const message = record.messages().find((each) => each.id === id);
      const request = record.request(id);
      if (message && message.stage !== "sorted") {
        record.sorted(id, { requests: [{ words: message.text.trim(), goes: { to: group, by: "owner" } }], answers: [], costUsd: 0 });
      } else if (request && ["asks", "looking"].includes(stateOf(request))) {
        record.goesOn(id, { to: group, by: "owner" });
      } else return { status: "refused", reason: request ? "It is with a group already." : "This request is not there any more." };
      handAll().catch((error: unknown) => say(`a request was not handed over: ${String(error)}`));
      look();
      return { status: "done" };
    },
    sentBack(askId, reason) {
      record.leg(askId, { state: "back", reason });
      waits.delete(askId);
      look();
    },
    look,
    groupsAre(present) {
      const here = new Set(present.map(({ id }) => id));
      for (const request of record.requests()) {
        const last = request.legs.at(-1);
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
      stopping.abort();
    },
  };
}
