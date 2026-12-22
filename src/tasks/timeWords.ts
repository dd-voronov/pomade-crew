// The times of a task and of a card as the commands print them.

import type { CardTimes } from "../cards/times.ts";
import { type TaskTimes, WORK_STATES } from "./times.ts";

const NOT_RECORDED = "not recorded";
const UNITS = [
  ["d", 24 * 60 * 60_000],
  ["h", 60 * 60_000],
  ["m", 60_000],
] as const;

/** `1d 2h 5m`; under a minute the seconds. */
export function durationWords(ms: number): string {
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s`;
  let left = ms;
  const words = UNITS.flatMap(([unit, size]) => {
    const count = Math.floor(left / size);
    left -= count * size;
    return count > 0 ? [`${count}${unit}`] : [];
  });
  return words.join(" ");
}

const orNot = (ms: number | null): string => (ms === null ? NOT_RECORDED : durationWords(ms));

/** The start and the end are fields of the task's own. */
export function taskTimeWords({ turnaround, parts, unrecorded, reviewing }: TaskTimes): Record<string, string> {
  return {
    turnaround: durationWords(turnaround),
    ...Object.fromEntries(WORK_STATES.map((state) => [state, orNot(parts && parts[state])])),
    ...(parts && unrecorded > 0 ? { not_recorded: durationWords(unrecorded) } : {}),
    reviewing: orNot(reviewing),
  };
}

export function cardTimeWords({ raisedAt, firstShownAt, answeredAt, reviewing, whole }: CardTimes): Record<string, string> {
  const time = (at: number): string => new Date(at).toISOString();
  return {
    raised: time(raisedAt),
    first_shown: firstShownAt !== null ? time(firstShownAt) : whole ? "not yet" : NOT_RECORDED,
    answered: answeredAt !== null ? time(answeredAt) : "not yet",
    reviewing: orNot(reviewing),
  };
}
