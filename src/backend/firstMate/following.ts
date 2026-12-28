// Reads from the groups' engines what became of the requests that are with their leaders, so no leader has to say that it
// took one. How a task ended is kept in the record: the group's board forgets it.

import type { Delivery } from "./delivery.ts";
import type { Requests } from "./record.ts";
import { isOpenTask, type Leg, type LegTask } from "./shapes.ts";

/** A leader may begin a task for a request well after the turn that read it. After one that it put a card up for, whenever the Owner answers. */
const READ_FOR_MS = 24 * 60 * 60_000;

export type Following = {
  /** Whether any request in this group may come further. */
  has: (groupId: string) => boolean;
  /** Reads them, in one group or in all. */
  read: (groupId?: string) => void;
};

export type FollowingOptions = { record: Requests; delivery: Pick<Delivery, "became" | "outcomeOf">; signal: AbortSignal; now: () => number; say: (words: string) => void };

export function followingOf({ record, delivery, signal, now, say }: FollowingOptions): Following {
  const isUntold = (task: LegTask): boolean => !isOpenTask(task) && task.outcome === undefined;
  const legs = (groupId?: string): Leg[] =>
    record.requests().flatMap(({ legs }) => {
      const last = legs.at(-1);
      if (!last || (groupId !== undefined && last.group !== groupId)) return [];
      return last.state === "there" || (last.state === "taken" && (last.at > now() - READ_FOR_MS || last.cards !== undefined || (last.tasks ?? []).some((task) => isOpenTask(task) || isUntold(task)))) ? [last] : [];
    });
  const telling = new Set<string>();
  const tell = async (askId: string, group: string, { id }: LegTask): Promise<void> => {
    const key = `${askId} ${id}`;
    if (telling.has(key)) return;
    telling.add(key);
    try {
      const outcome = await delivery.outcomeOf(id, group);
      const leg = record.requests().flatMap(({ legs }) => legs).find((each) => each.askId === askId);
      if (outcome === undefined || signal.aborted || !leg?.tasks?.some((task) => task.id === id && isUntold(task))) return;
      record.leg(askId, { tasks: leg.tasks.map((task) => (task.id === id ? { ...task, outcome } : task)) });
    } finally {
      telling.delete(key);
    }
  };
  return {
    has: (groupId) => legs(groupId).length > 0,
    read(groupId) {
      for (const { askId, group, state, turn, tasks = [], cards } of legs(groupId)) {
        const became = delivery.became(askId, group);
        if (became === undefined) continue;
        if (became === "gone") {
          if (state === "there") record.leg(askId, { state: "called-back" });
          continue;
        }
        const present = became.tasks.map(({ id, key, title, began, status }): LegTask => {
          const outcome = tasks.find((task) => task.id === id && task.status === status)?.outcome;
          return { id, key, title, began, status, ...(outcome === undefined ? {} : { outcome }) };
        });
        const isOther = JSON.stringify(present) !== JSON.stringify(tasks);
        const isOtherCards = (cards !== undefined || became.cards.length > 0) && became.cards.join() !== cards?.join();
        const isTaken = state === "taken" || present.length > 0 || became.state === "ended" || became.state === "failed";
        if (isOther || isOtherCards || became.state !== turn || isTaken !== (state === "taken")) record.leg(askId, { turn: became.state, state: isTaken ? "taken" : "there", ...(isOther ? { tasks: present } : {}), ...(isOtherCards ? { cards: became.cards } : {}) });
        for (const task of present.filter(isUntold)) void tell(askId, group, task).catch((error: unknown) => say(`how a task ended was not read: ${String(error)}`));
      }
    },
  };
}
