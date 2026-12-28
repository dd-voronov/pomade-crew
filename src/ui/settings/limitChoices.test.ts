import { expect, it } from "vitest";

import { costChoice, costWords, crewmatesChoices, summaryChoices, summaryPointOf } from "./limitChoices";

const ids = (choices: (readonly [string, string])[]): string => choices.map(([id]) => id).join(" ");

it("offers what the Owner chose, and has a saved value of another kind in its place", () => {
  expect(ids(summaryChoices("automatic"))).toBe("automatic 400000 500000 model");
  expect(ids(summaryChoices(150_000))).toBe("automatic 150000 400000 500000 model");
  expect(summaryChoices(300_000)[1]).toEqual(["300000", "At 300,000 tokens"]);
  expect(ids(crewmatesChoices(4))).toBe("1 2 3 4 5 6 8 10");
  expect(ids(crewmatesChoices(7))).toBe("1 2 3 4 5 6 7 8 10");
  expect([summaryPointOf("400000"), summaryPointOf("model"), summaryPointOf("250000")]).toEqual([400_000, "model", undefined]);
});

it("knows an amount of the list, no limit and an amount of one's own", () => {
  expect(([50, "none", 75, 12.5] as const).map(costChoice)).toEqual(["50", "none", "own", "own"]);
  expect(([50, "none", 12.5] as const).map(costWords)).toEqual(["$50", "No limit", "$12.50"]);
});
