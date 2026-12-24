import { afterEach, expect, it } from "vitest";
import { resetWhen } from "../modelWhy.ts";
import { formatResetText } from "../quota.ts";
import { followHourCycle, formatDate, formatDateTime, formatTime } from "./format.ts";
import { englishOf, said } from "./said.ts";

const AT = new Date(2026, 10, 11, 5, 24).getTime();
const LATE = new Date(2026, 10, 11, 15, 11).getTime();
const TIME = { hour: "numeric", minute: "2-digit" } as const;

/** Every form a person reads a time of day in. */
const forms = (at: number) => [
  formatTime(at, TIME),
  formatDateTime(at, { month: "short", day: "numeric", ...TIME }),
  formatDateTime(at, { dateStyle: "medium", timeStyle: "short" }),
  formatResetText(at, at),
  resetWhen(at, at),
  englishOf(said("cardAskNoticeQuoteLabel", { time: { time: at } })),
];

afterEach(() => followHourCycle(undefined));

it("writes every time of day in the hours the host names, as they are at that moment", () => {
  let hours: "h12" | "h23" = "h23";
  followHourCycle(() => hours);
  expect(forms(AT)).toEqual([
    "05:24",
    "Nov 11, 05:24",
    "Nov 11, 2026, 05:24",
    "resets 05:24",
    "05:24",
    "Your message, 05:24",
  ]);
  expect(formatTime(new Date(2026, 10, 11, 0, 5), TIME)).toBe("00:05");
  expect(formatDate(AT, { month: "short", day: "numeric" })).toBe("Nov 11");
  hours = "h12";
  expect(forms(LATE)).toEqual([
    "3:11 PM",
    "Nov 11, 3:11 PM",
    "Nov 11, 2026, 3:11 PM",
    "resets 3:11 PM",
    "3:11 PM",
    "Your message, 3:11 PM",
  ]);
});

it("keeps the forms there are where no host names any", () => {
  expect([formatResetText(LATE, LATE), resetWhen(LATE, LATE)]).toEqual(["resets 3:11pm", "15:11"]);
});
