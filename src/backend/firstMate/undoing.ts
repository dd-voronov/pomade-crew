// Calls a request back from the group that has it, however far it has got. The leg is `calling-back` in the record before
// anything is done, with what the Owner makes of the request then: nothing, another group, or a conversation. Every step
// can be made again, and all are after a stop.

import type { CallBackAnswer } from "../../firstMate/api.ts";
import type { Delivery } from "./delivery.ts";
import type { Handing } from "./handing.ts";
import { leftOf, stopsOf } from "./left.ts";
import type { Requests } from "./record.ts";
import { type GroupName, isOpenTask, type Leg } from "./shapes.ts";

/** What comes of a request then: without a group, a conversation. */
export type Next = { to?: GroupName };

export type Undoing = {
  takeFrom: (leg: Leg, stopWork: boolean, next?: Next) => Promise<CallBackAnswer>;
  /** Goes on with all that is being called back. */
  all: () => void;
};

export type UndoingOptions = {
  record: Requests;
  delivery: Pick<Delivery, "callBack" | "tasksOf">;
  handing: Handing;
  signal: AbortSignal;
  /** Reads what the group did for its requests. */
  follow: (groupId: string) => void;
  /** What comes next has begun. */
  wentOn: () => void;
  say: (words: string) => void;
  readsAfterMs: number;
  answersAfterMs: number;
};

export function undoingOf({ record, delivery, handing, signal, follow, wentOn, say, readsAfterMs, answersAfterMs }: UndoingOptions): Undoing {
  const hasStopped = (): boolean => signal.aborted;
  const legNow = (askId: string): Leg | undefined => record.requests().flatMap(({ legs }) => legs).find((each) => each.askId === askId);
  /**
   * Goes on with a leg that is `calling-back` until it has ended, or its engine is away. Each round does all steps again: the leader is told,
   * the tasks are closed, and what became of them is read. The last round comes after the leader's turn, which may have begun one more.
   */
  const undo = async (askId: string): Promise<void> => {
    await handing.settled(askId);
    for (;;) {
      const leg = legNow(askId);
      if (hasStopped() || leg?.state !== "calling-back") return;
      const undone = await delivery.callBack(askId, leg.group, leg.stopWork === true);
      // Without an engine it goes on at its start.
      if (hasStopped() || !undone) return;
      const { isOver, tasks } = undone;
      // The Owner may have allowed it while this round ran.
      if (isOver && !leg.stopWork && legNow(askId)?.stopWork) continue;
      if (isOver && !leg.stopWork && stopsOf(tasks).length > 0) {
        record.staysWith(askId);
        return follow(leg.group);
      }
      if (isOver) {
        record.calledBack(askId, leftOf(tasks));
        return wentOn();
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
  const all = (): void => {
    for (const { legs } of record.requests()) for (const { askId, state } of legs) if (state === "calling-back") void undoOnce(askId);
  };

  /** Calls the request back from the group that has it; `next` is where it goes then. */
  const takeFrom = async ({ askId, group }: Leg, stopWork: boolean, next?: Next): Promise<CallBackAnswer> => {
    // While its engine is away, the record says what it knew last.
    const stops = (): ReturnType<typeof stopsOf> => {
      const found = delivery.tasksOf(askId, group);
      return found ? stopsOf(found) : (legNow(askId)?.tasks ?? []).flatMap(({ id, key, title, began, status }) => (began && isOpenTask({ status }) ? [{ id, key, title }] : []));
    };
    const asks = (): CallBackAnswer | undefined => {
      const found = stops();
      return found.length > 0 && !stopWork && !legNow(askId)?.stopWork ? { status: "asks", tasks: found } : undefined;
    };
    const asked = asks();
    if (asked) return asked;
    record.callsBack(askId, { stopWork, ...(next ? { next } : {}) });
    handing.forget(askId);
    let timer: NodeJS.Timeout | undefined;
    const isLong = await Promise.race([undoOnce(askId).then(() => false), new Promise<true>((resolve) => (timer = setTimeout(() => resolve(true), answersAfterMs)))]);
    clearTimeout(timer);
    const leg = legNow(askId);
    if (leg?.state === "called-back") return { status: "called-back", left: leg.left ?? [] };
    if (leg?.unsent && !isLong && delivery.tasksOf(askId, group) === undefined) {
      // Its group has not begun with it. What a stop may have left there is taken out when the engine starts.
      record.sendsNext(askId);
      wentOn();
      return { status: "called-back", left: [] };
    }
    // The leader began a task as the Owner pressed.
    const late = asks();
    if (late) return late;
    return { status: "calling-back" };
  };
  return { takeFrom, all };
}
