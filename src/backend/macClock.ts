// How this Mac shows a time of day, for every time the backend writes for a person and for the pages, which can't read
// it. macOS keeps it in several settings (the region, "24-hour time", its opposite), so its own formatter is asked what
// it makes of an hour. A change is noticed when a page asks again, which it does each time it comes to the front.

import { execFile } from "node:child_process";

import type { ApiHandler } from "pomade-kit/sdk";

import { CLOCK_METHODS, clockTime, type HourCycle, type MacClock, untilWords, usualHours } from "../clock.ts";
import { closedToOthers } from "./closedToOthers.ts";

const PATTERN = 'ObjC.import("Foundation"); $.NSDateFormatter.dateFormatFromTemplateOptionsLocale("j", 0, $.NSLocale.currentLocale).js';
/** What was read stands so long: several pages ask at once. */
const FRESH_MS = 5000;
const WITHIN_MS = 5000;

/** The Mac's pattern for an hour, such as `h a` or `HH`. `settings` stand in for the Mac's own, as `defaults` names them. */
export const hourPattern = (settings: readonly string[] = []): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", PATTERN, "--", ...settings], { timeout: WITHIN_MS }, (error, out) => (error ? reject(error) : resolve(out.trim())));
  });
export const hoursOf = (pattern: string): HourCycle => (/[Hk]/.test(pattern) ? "h23" : "h12");

let known: HourCycle | undefined;
export const macHours = (): HourCycle => known ?? usualHours();
/** For tests, which must not follow the Mac they run on. */
export const setMacHours = (hours: HourCycle): void => void (known = hours);

/** A time of day in what a person reads. */
export const clockWords = (at: number): string => clockTime(at, macHours());
/** A moment ahead in a sentence. */
export const untilClock = (at: number, now: number): string => untilWords(at, now, macHours());

export type MacClockOptions = {
  /** The Mac shows its times another way now. */
  changed: () => void;
  say: (words: string) => void;
  read?: () => Promise<string>;
  now?: () => number;
};

export function macClock({ changed, say, read = hourPattern, now = Date.now }: MacClockOptions): { handlers: Record<string, ApiHandler>; look: () => Promise<void> } {
  let readAt: number | undefined;
  let reading: Promise<void> | undefined;
  let refused = false;
  const readNow = async (): Promise<void> => {
    try {
      const hours = hoursOf(await read());
      const before = macHours();
      known = hours;
      refused = false;
      if (hours !== before) changed();
    } catch (error) {
      if (!refused) say(`how this Mac shows the time could not be read: ${error instanceof Error ? error.message : String(error)}`);
      refused = true;
    }
    readAt = now();
  };
  const look = (): Promise<void> => {
    if (readAt !== undefined && now() - readAt < FRESH_MS) return Promise.resolve();
    return (reading ??= readNow().finally(() => (reading = undefined)));
  };
  return {
    look,
    handlers: closedToOthers({ [CLOCK_METHODS.read]: async () => (await look(), { hours: macHours() } satisfies MacClock) }, []),
  };
}
