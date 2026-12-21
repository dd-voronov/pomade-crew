import { describe, expect, it } from "vitest";

import { fullTime, shortTime } from "./time";

const at = (...parts: [number, number, number, number?, number?]): number => new Date(...parts).getTime();

describe("a moment in a list", () => {
  const now = at(2026, 0, 1, 9, 30);
  it("is the time today, then Yesterday, the day, and the year once it is another", () => {
    expect(shortTime(at(2026, 0, 1, 0, 5), now)).toBe("00:05");
    expect(shortTime(at(2025, 11, 31, 23, 59), now)).toBe("Yesterday");
    expect(shortTime(at(2025, 11, 18), now)).toBe("18 Dec 2025");
    expect(shortTime(at(2026, 0, 3), at(2026, 5, 1))).toBe("3 Jan");
    expect(fullTime(at(2025, 11, 18, 14, 2))).toBe("18 Dec 2025, 14:02");
  });
});
