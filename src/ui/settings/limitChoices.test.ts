import { expect, it } from "vitest";

import { costChoice, costWords, summaryChoices, summaryPointOf } from "./limitChoices";

const ids = (choices: (readonly [string, string])[]): string => choices.map(([id]) => id).join(" ");

it("offers what the Owner chose, and has a saved value of another kind in its place", () => {
  expect(ids(summaryChoices("automatic"))).toBe("automatic 400000 500000 model");
  expect(ids(summaryChoices(150_000))).toBe("automatic 150000 400000 500000 model");
  expect(summaryChoices(300_000)[1]).toEqual(["300000", "At 300,000 tokens"]);
  expect([summaryPointOf("400000"), summaryPointOf("model"), summaryPointOf("250000")]).toEqual([400_000, "model", undefined]);
});

it("knows an amount of the list, no limit and an amount of one's own", () => {
  expect(([50, "none", 75, 12.5] as const).map(costChoice)).toEqual(["50", "none", "own", "own"]);
  expect(([50, "none", 12.5] as const).map(costWords)).toEqual(["$50", "No limit", "$12.50"]);
});
