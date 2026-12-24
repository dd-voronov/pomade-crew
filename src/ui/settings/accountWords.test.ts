import { describe, expect, it } from "vitest";

import type { AccountLimitState } from "../../engine/api";
import { setMacHours } from "../core/macClock";
import { failedWords, limitWords, planWords, stopWords } from "./accountWords";

// These sentences are read with 24 hours; `src/ui/core/time.test.ts` holds both.
setMacHours("h23");

const NOW = new Date(2026, 11, 22, 12).getTime();
const at = (day: number, hour: number): number => new Date(2026, 11, day, hour).getTime();
const reading = (about: string, fields: Partial<AccountLimitState> = {}): AccountLimitState => ({ kind: "reading", about, refused: false, ...fields });

describe("the crew's account in words", () => {
  it("names the plan, and an organisation that says more than the e-mail", () => {
    const nora = { status: "signed-in", email: "nora@example.com", plan: "Max" } as const;
    expect(planWords(nora)).toBe("Claude Max");
    expect(planWords({ ...nora, organization: "Nora@example.com's Organization" })).toBe("Claude Max");
    expect(planWords({ ...nora, plan: "Team", organization: "Bakery" })).toBe("Claude Team · Bakery");
    expect(planWords({ status: "signed-in" })).toBe("Claude");
  });

  it("tells of a limit that is used up or nearly so, each once, and of no other", () => {
    const limits = [
      reading("five_hour", { used: 0.62 }),
      reading("seven_day", { used: 0.919, resetsAt: at(24, 9) }),
      reading("five_hour", { refused: true, resetsAt: at(22, 18) }),
      { kind: "cut-off", about: "five_hour", refused: true, resetsAt: at(22, 18) } as const,
      reading("seven_day_opus", { refused: true }),
      { kind: "cut-off", about: "signed_out", refused: true } as const,
      { kind: "cut-off", about: "no_headroom", refused: true } as const,
    ];
    expect(limitWords(limits, NOW)).toEqual([
      { text: "91% of the weekly limit is used, back at Thu 09:00", used: false },
      { text: "The 5-hour limit is used up until 18:00", used: true },
      { text: "The limit of Opus is used up", used: true },
      { text: "The limit is used up", used: true },
    ]);
  });

  it("counts who stops at a sign-out", () => {
    expect([0, 1, 5].map(stopWords)).toEqual(["The crew then waits until you sign in again.", "1 crewmate stops at once. Its work is kept.", "5 crewmates stop at once. Their work is kept."]);
  });

  it("blames the code only when Claude Code does", () => {
    expect(failedWords("OAuth error: Invalid code.")).toContain("did not take this code");
    expect(failedWords("OAuth error: getaddrinfo ENOTFOUND")).toBe("The sign-in did not work. Get a new code and try again.");
  });
});
