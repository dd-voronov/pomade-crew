// What a task's times are, from the facts kept of it: its start and end, the changes of its crewmate's state on its
// history, and the spans in which its cards were in front of the Owner. Sums are computed here and stored nowhere.

import { type CardReviews, reviewedMs } from "../cards/times.ts";

/**
 * What goes on with a started task, one of these at any moment; the first that fits. `working`: its crewmate's turn
 * runs. `paused`: it was paused, and its turn is over. `waiting`: it waits on the Owner, at a prompt in its terminal or,
 * its turn over, with a card up that asks for a decision. `stopped`: no session of its crewmate's runs, or its session
 * ended and nobody has sent it on since. `idle`: all else.
 */
export const WORK_STATES = ["working", "paused", "waiting", "stopped", "idle"] as const;
export type WorkState = (typeof WORK_STATES)[number];

/** A line of a task's history: from `at` on it is in this state. */
export type StateEvent = { at: number; kind: "state"; state: WorkState };

/** Milliseconds throughout. The parts and `unrecorded` add up to `turnaround` exactly; `reviewing` may overlap any. */
export type TaskTimes = {
  startedAt: number;
  /** Null while the task is not closed: it is counted up to now. */
  closedAt: number | null;
  /** From the start to the end by the calendar, nights and weekends too. */
  turnaround: number;
  /** How long it was in each state; null when none was recorded. */
  parts: Record<WorkState, number> | null;
  /** The time no state is known for. */
  unrecorded: number;
  /** How long its cards were in front of the Owner before it closed; null when that was not recorded. */
  reviewing: number | null;
};

/**
 * The times of a task that has started. The lines may come in any order, as after a sync or a clock set back; of those
 * at one moment the later line counts. A state this version does not know is time not recorded.
 */
export function taskTimes(task: { startedAt: number; closedAt?: number }, states: readonly StateEvent[], cards: readonly CardReviews[], now: number): TaskTimes {
  const { startedAt, closedAt = null } = task;
  const end = Math.max(startedAt, closedAt ?? now);
  const parts: Record<WorkState, number> = { working: 0, paused: 0, waiting: 0, stopped: 0, idle: 0 };
  let unrecorded = 0;
  let at = startedAt;
  let state: WorkState | undefined;
  const until = (moment: number): void => {
    const next = Math.min(Math.max(moment, at), end);
    if (state === undefined) unrecorded += next - at;
    else parts[state] += next - at;
    at = next;
  };
  for (const line of [...states].sort((a, b) => a.at - b.at)) {
    until(line.at);
    state = WORK_STATES.find((known) => known === line.state);
  }
  until(end);
  const recorded = states.length > 0;
  const spans = cards.flatMap((card) => card.spans);
  const allWhole = recorded && cards.every(({ whole }) => whole);
  return {
    startedAt,
    closedAt,
    turnaround: end - startedAt,
    parts: recorded ? parts : null,
    unrecorded,
    reviewing: allWhole || spans.length > 0 ? reviewedMs(spans, startedAt, end) : null,
  };
}
