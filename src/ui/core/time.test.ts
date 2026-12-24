import { beforeEach, describe, expect, it } from "vitest";

import { macHours, setMacHours } from "./macClock";
import { fullTime, shortTime, sinceWords, untilTime, whenWords } from "./time";

const at = (...parts: [number, number, number, number?, number?]): number => new Date(...parts).getTime();
beforeEach(() => setMacHours("h12"));
/** Read with 12 hours, then with 24. */
const both = (words: () => string): string[] => (["h12", "h23"] as const).map((hours) => (setMacHours(hours), words().replaceAll("\u00a0", " ")));

describe("a moment in a list", () => {
  const now = at(2026, 0, 1, 23, 30);
  it("is the time today, then Yesterday, the day, and the year once it is another", () => {
    expect(both(() => shortTime(at(2026, 0, 1, 0, 5), now))).toEqual(["12:05 AM", "00:05"]);
    expect(both(() => shortTime(at(2026, 0, 1, 5, 24), now))).toEqual(["5:24 AM", "05:24"]);
    expect(both(() => shortTime(at(2026, 0, 1, 12, 0), now))).toEqual(["12:00 PM", "12:00"]);
    expect(shortTime(at(2025, 11, 31, 23, 59), now)).toBe("Yesterday");
    expect(shortTime(at(2025, 11, 18), now)).toBe("18 Dec 2025");
    expect(shortTime(at(2026, 0, 3), at(2026, 5, 1))).toBe("3 Jan");
    expect(both(() => fullTime(at(2025, 11, 18, 14, 2)))).toEqual(["18 Dec 2025, 2:02 PM", "18 Dec 2025, 14:02"]);
  });

  it("stands in a sentence", () => {
    expect(both(() => sinceWords(at(2026, 0, 1, 9, 5), now))).toEqual(["today 9:05 AM", "today 09:05"]);
    expect(both(() => whenWords(at(2026, 0, 1, 9, 5), now))).toEqual(["at 9:05 AM", "at 09:05"]);
    const before = [at(2025, 11, 31, 9), at(2025, 11, 18)];
    expect(before.map((each) => sinceWords(each, now))).toEqual(["yesterday", "18 Dec 2025"]);
    expect(before.map((each) => whenWords(each, now))).toEqual(["yesterday", "on 18 Dec 2025"]);
  });

  it("never breaks a line before AM or PM", () => {
    expect(macHours()).toBe("h12");
    expect(shortTime(at(2026, 0, 1, 5, 24), now)).toBe("5:24\u00a0AM");
  });
});

describe("a moment ahead", () => {
  const now = at(2026, 11, 29, 23, 50);
  it("is the time today, then with the weekday, and with the day from the same weekday on", () => {
    expect(both(() => untilTime(at(2026, 11, 29, 23, 55), now))).toEqual(["11:55 PM", "23:55"]);
    expect(both(() => untilTime(at(2026, 11, 30, 0, 5), now))).toEqual(["Wed 12:05 AM", "Wed 00:05"]);
    expect(both(() => untilTime(at(2027, 0, 4, 23, 59), now))).toEqual(["Mon 11:59 PM", "Mon 23:59"]);
    expect(both(() => untilTime(at(2027, 0, 5, 9), now))).toEqual(["5 Jan 9:00 AM", "5 Jan 09:00"]);
  });
});
