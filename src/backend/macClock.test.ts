import { afterEach, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import { CLOCK_METHODS } from "../clock.ts";
import { clockWords, hourPattern, hoursOf, macClock, macHours, setMacHours, untilClock } from "./macClock.ts";

const at = (hour: number, minute: number): number => new Date(2026, 11, 24, hour, minute).getTime();
afterEach(() => setMacHours("h12"));

it.runIf(process.platform === "darwin")("reads what macOS makes of its own settings, the switch for 24 hours and the region", async () => {
  const given = async (settings: Record<string, string>) => hoursOf(await hourPattern(Object.entries(settings).flatMap(([name, value]) => [`-Apple${name}`, value])));
  // As `defaults` writes a yes or no: the text "1" is not taken for the switch.
  const [on, off] = ["<true/>", "<false/>"];
  expect(await given({ Locale: "en_US", ICUForce12HourTime: off, ICUForce24HourTime: on })).toBe("h23");
  expect(await given({ Locale: "en_GB", ICUForce12HourTime: on, ICUForce24HourTime: off })).toBe("h12");
  expect(await given({ Locale: "en_US", ICUForce12HourTime: off, ICUForce24HourTime: off })).toBe("h12");
  expect(await given({ Locale: "en_GB", ICUForce12HourTime: off, ICUForce24HourTime: off })).toBe("h23");
  // An English Mac in a region of 24 hours, which its language alone does not tell.
  expect(await given({ Locale: "en_US@rg=eszzzz", ICUForce12HourTime: off, ICUForce24HourTime: off })).toBe("h23");
});

it("writes a time by what was read, and tells the pages when the Mac's setting changed", async () => {
  setMacHours("h12");
  let [pattern, time, told] = ["h a", 0, 0];
  const { handlers } = macClock({ changed: () => void (told += 1), say: () => undefined, read: () => Promise.resolve(pattern), now: () => time });
  const ask = () => Promise.resolve(handlers[CLOCK_METHODS.read]?.(null, { from: APP_ID } as never));
  expect(await ask()).toEqual({ hours: "h12" });
  expect([clockWords(at(15, 11)), untilClock(at(23, 5), at(9, 0))]).toEqual(["3:11\u00a0PM", "11:05\u00a0PM"]);
  pattern = "HH";
  expect(await ask()).toEqual({ hours: "h12" });
  time += 10_000;
  expect(await ask()).toEqual({ hours: "h23" });
  expect([clockWords(at(15, 11)), clockWords(at(5, 4)), told]).toEqual(["15:11", "05:04", 1]);
});

it("keeps what it knew when the Mac does not answer, and says so once", async () => {
  setMacHours("h23");
  const said: string[] = [];
  let time = 0;
  const { look } = macClock({ changed: () => undefined, say: (words) => void said.push(words), read: () => Promise.reject(new Error("no answer")), now: () => time });
  await look();
  time += 10_000;
  await look();
  expect(macHours()).toBe("h23");
  expect(said).toEqual(["how this Mac shows the time could not be read: no answer"]);
});
