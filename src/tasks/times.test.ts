import { describe, expect, it } from "vitest";

import type { CardReviews } from "../cards/times.ts";
import { type StateEvent, taskTimes, WORK_STATES } from "./times.ts";
import { durationWords, taskTimeWords } from "./timeWords.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = Date.UTC(2026, 0, 5, 10);
const line = (minutes: number, state: string): StateEvent => ({ at: START + minutes * MINUTE, kind: "state", state: state as StateEvent["state"] });
const seen = (...spans: [number, number][]): CardReviews => ({ whole: true, spans: spans.map(([from, to]) => ({ from: START + from * MINUTE, to: START + to * MINUTE })) });
const closed = (minutes: number) => ({ startedAt: START, closedAt: START + minutes * MINUTE });
const total = ({ parts, unrecorded }: ReturnType<typeof taskTimes>): number => WORK_STATES.reduce((sum, state) => sum + (parts?.[state] ?? 0), unrecorded);

describe("the times of a task", () => {
  it("are its work, its wait, the answer and more work, and add up to the turnaround", () => {
    const states = [line(0, "working"), line(30, "waiting"), line(90, "idle"), line(91, "working"), line(101, "stopped")];
    const times = taskTimes(closed(103), states, [seen([80, 85]), seen([84, 90], [100, 200])], START + 48 * HOUR);
    expect(times).toEqual({
      startedAt: START,
      closedAt: START + 103 * MINUTE,
      turnaround: 103 * MINUTE,
      parts: { working: 40 * MINUTE, paused: 0, waiting: 60 * MINUTE, idle: MINUTE, stopped: 2 * MINUTE },
      unrecorded: 0,
      // What two cards share counts once, and what comes after the close does not.
      reviewing: 13 * MINUTE,
    });
    expect(total(times)).toBe(times.turnaround);
  });

  it("run up to now while the task is not closed", () => {
    expect(taskTimes({ startedAt: START }, [line(0, "working")], [], START + 7)).toMatchObject({ closedAt: null, turnaround: 7, parts: { working: 7 }, reviewing: 0 });
  });

  it("are not recorded for a task from before Crew kept them, and never zero", () => {
    const times = taskTimes(closed(60), [], [{ whole: false, spans: [] }], START + 60 * MINUTE);
    expect(times).toMatchObject({ turnaround: HOUR, parts: null, unrecorded: HOUR, reviewing: null });
    const not = "not recorded";
    expect(taskTimeWords(times)).toEqual({ turnaround: "1h", working: not, paused: not, waiting: not, stopped: not, idle: not, reviewing: not });
  });

  it("say what is missing of a task that was at work when Crew began to keep them, or was kept by a newer Crew", () => {
    const times = taskTimes(closed(60), [line(20, "working"), line(30, "asleep"), line(45, "idle")], [], START);
    expect(times).toMatchObject({ parts: { working: 10 * MINUTE, idle: 15 * MINUTE }, unrecorded: 35 * MINUTE });
    expect(taskTimeWords(times)).toMatchObject({ working: "10m", waiting: "0s", not_recorded: "35m" });
  });

  it("tell a pause from work and from the wait for the Owner", () => {
    const times = taskTimes(closed(60), [line(0, "working"), line(10, "paused"), line(40, "working"), line(45, "waiting")], [], START);
    expect(times).toMatchObject({ unrecorded: 0, parts: { working: 15 * MINUTE, paused: 30 * MINUTE, waiting: 15 * MINUTE } });
    expect(taskTimeWords(times)).toMatchObject({ paused: "30m" });
  });

  it("add up whatever the lines and the clocks are", () => {
    // A generator of its own, so a failure comes again.
    let seed = 7;
    const next = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 2000; round += 1) {
      const states = Array.from({ length: next(12) }, (): StateEvent => ({ at: START - 1000 + next(5000), kind: "state", state: WORK_STATES[next(WORK_STATES.length)] ?? "idle" }));
      // The end may be before the start.
      const task = { startedAt: START, ...(next(2) === 0 ? { closedAt: START - 500 + next(4000) } : {}) };
      const now = START - 500 + next(4000);
      const times = taskTimes(task, states, [], now);
      expect(times.turnaround).toBe(Math.max(0, (task.closedAt ?? now) - START));
      expect(total(times)).toBe(times.turnaround);
      expect(Math.min(times.unrecorded, ...Object.values(times.parts ?? {}))).toBeGreaterThanOrEqual(0);
      const at = states.map((each) => each.at);
      // The order of the lines matters only between those of one moment.
      if (new Set(at).size === at.length) expect(taskTimes(task, [...states].reverse(), [], now)).toEqual(times);
    }
  });
});

it.each([[0, "0s"], [59_999, "59s"], [MINUTE, "1m"], [25 * HOUR + 90_000, "1d 1h 1m"], [48 * HOUR, "2d"]])("says %d as %s", (ms, words) => {
  expect(durationWords(ms)).toBe(words);
});
