// Which words that join writing systems a crewmate's report may hold.

import { expect, it } from "vitest";

import { implausibleReport } from "./ported/core/orchestrator/reportPlausibility.ts";

const reportWith = (word: string): string => `Готово: ${word} видно в отчёте.`;

it.each(["API-ключ", "git-ветку", "CI-проверки", "web-версия", "PRы", "ключ-API"])("accepts %s, which joins Latin and Cyrillic", (word) => {
  expect(implausibleReport(reportWith(word))).toBeUndefined();
});

it.each(["API-ключ-新天", "ключ-API-λ", "新天-API-ключ"])("refuses %s, a word of three writing systems", (word) => {
  expect(implausibleReport(reportWith(word))).toBe("it mixes writing systems inside one word");
});

it("refuses a word that joins two writing systems no language joins", () => {
  expect(implausibleReport("Finished the quiz timerไทย today.")).toBe("it mixes writing systems inside one word");
});
