// The time of day as the Owner's Mac shows it, 12 or 24 hours. The backend reads the Mac's setting
// (`src/backend/macClock.ts`) and the pages ask the backend for it (`src/ui/core/macClock.ts`): neither Node's nor
// Chromium's own formats follow the switch "24-hour time" of macOS.

export type HourCycle = "h12" | "h23";

/** What this process's own formats say, while the Mac's setting is not known. */
export const usualHours = (): HourCycle => (/^h1/.test(new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle ?? "") ? "h12" : "h23");

const two = (part: number): string => String(part).padStart(2, "0");

/** `5:24 AM` or `05:24`. The space never breaks a line. */
export function clockTime(at: number | Date, hours: HourCycle): string {
  const date = new Date(at);
  const [hour, minute] = [date.getHours(), two(date.getMinutes())];
  return hours === "h12" ? `${hour % 12 || 12}:${minute}\u00a0${hour < 12 ? "AM" : "PM"}` : `${two(hour)}:${minute}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const dayOf = (date: Date): string => `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""}`;

/** A moment ahead: the time today, with the weekday in the days after, and with the day once the weekday comes around again. */
export function untilWords(at: number, now: number, hours: HourCycle): string {
  const [date, today] = [new Date(at), new Date(now)];
  const time = clockTime(date, hours);
  if (date.toDateString() === today.toDateString()) return time;
  const nextWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
  return `${date < nextWeek ? (DAYS[date.getDay()] ?? "") : dayOf(date)} ${time}`;
}

export const CLOCK_METHODS = {
  /** No parameters → `MacClock`. */
  read: "clock.read",
} as const;
/** `{}`: the Mac shows its times another way now. */
export const CLOCK_CHANGED = "clock.changed";
export type MacClock = { hours: HourCycle };
