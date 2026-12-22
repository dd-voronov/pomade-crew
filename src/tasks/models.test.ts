import { expect, it } from "vitest";

import { STARTING_TABLE, withPick } from "./models.ts";

it("a pick takes the place of its level's first model, and the rest of the table stays", () => {
  const second = { model: "haiku", effort: "low" };
  const table = { ...STARTING_TABLE, low: [{ model: "sonnet", effort: "medium" }, second] as const };
  const pick = { model: "opus", effort: "high" };
  expect(withPick(table, "low", pick)).toEqual({ ...STARTING_TABLE, low: [pick, second] });
});
