import { expect, it } from "vitest";

import { reviewClock } from "./reviewClock";

const MINUTE = 60_000;
const IN_FRONT = { shown: true, focused: true };
const BEHIND = { shown: false, focused: true };
const AWAY = { shown: true, focused: false };

/** A clock looked at every second; the spans that are over, in seconds. */
function counted() {
  const spans: [number, number][] = [];
  let told = 0;
  let at = 0;
  const clock = reviewClock(({ from, to }, over) => (over ? spans.push([from / 1000, to / 1000]) : (told += 1)));
  return {
    spans,
    told: () => told,
    acted: () => clock.acted(at),
    /** The time goes on this long with the card so. */
    go(ms: number, now: Parameters<typeof clock.look>[1]) {
      for (const end = at + ms; at < end; at += 1000) clock.look(at, now);
    },
    sleep: (ms: number) => void (at += ms),
    end: () => clock.end(at),
  };
}

it("counts while the card is in front, and not behind another tab", () => {
  const { spans, go, end, told } = counted();
  go(30_000, IN_FRONT);
  go(60_000, BEHIND);
  go(10_000, IN_FRONT);
  end();
  expect(spans).toEqual([[0, 30], [90, 100]]);
  // Told while it goes on, so little is lost with the frame.
  expect(told()).toBe(8);
});

it("stops when the keyboard leaves Crew, until the Owner does something on the card", () => {
  const { spans, go, acted, end } = counted();
  go(30_000, IN_FRONT);
  go(30_000, AWAY);
  acted();
  go(10_000, AWAY);
  end();
  expect(spans).toEqual([[0, 30], [60, 70]]);
});

it("counts a card opened with the keyboard elsewhere in Pomade", () => {
  const { spans, go, end } = counted();
  go(30_000, AWAY);
  end();
  expect(spans).toEqual([[0, 30]]);
});

it("stops five minutes after the last thing the Owner did", () => {
  const { spans, go, acted, end } = counted();
  go(2 * MINUTE, IN_FRONT);
  acted();
  go(20 * MINUTE, IN_FRONT);
  acted();
  go(MINUTE, IN_FRONT);
  end();
  expect(spans).toEqual([[0, 420], [1320, 1380]]);
});

it("counts nothing of the time the Mac slept", () => {
  const { spans, go, sleep, end } = counted();
  go(30_000, IN_FRONT);
  sleep(2 * MINUTE);
  go(10_000, IN_FRONT);
  end();
  expect(spans).toEqual([[0, 29], [150, 160]]);
});
