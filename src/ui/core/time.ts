import { clockTime, dayOf, untilWords } from "../../clock";
import { macHours } from "./macClock";

const clock = (date: Date): string => clockTime(date, macHours());

/** How a moment stands to now: `today` with its time, `yesterday`, or its day, with the year once it is another. */
function momentOf(at: number, now: number): { on: "today" | "yesterday" | "day"; text: string } {
  const date = new Date(at);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return { on: "today", text: clock(date) };
  if (date.toDateString() === new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).toDateString()) return { on: "yesterday", text: "yesterday" };
  return { on: "day", text: date.getFullYear() === today.getFullYear() ? dayOf(date) : `${dayOf(date)} ${date.getFullYear()}` };
}

/** A moment as a list shows it: the time today, "Yesterday", the day, and the year once it is another. */
export function shortTime(at: number, now: number): string {
  const { on, text } = momentOf(at, now);
  return on === "yesterday" ? "Yesterday" : text;
}

/** A moment after a verb, as in "discarded …": `today 5:24 AM`, `yesterday`, `18 Dec`. */
export function sinceWords(at: number, now: number): string {
  const { on, text } = momentOf(at, now);
  return on === "today" ? `today ${text}` : text;
}

/** A moment in the middle of a sentence: `at 5:24 AM`, `yesterday`, `on 18 Dec`. */
export function whenWords(at: number, now: number): string {
  const { on, text } = momentOf(at, now);
  return on === "today" ? `at ${text}` : on === "day" ? `on ${text}` : text;
}

/** A moment ahead: the time today, with the weekday in the days after, and with the day once the weekday comes around again. */
export const untilTime = (at: number, now: number): string => untilWords(at, now, macHours());

/** The whole moment, for a tooltip. */
export const fullTime = (at: number): string => {
  const date = new Date(at);
  return `${dayOf(date)} ${date.getFullYear()}, ${clock(date)}`;
};
