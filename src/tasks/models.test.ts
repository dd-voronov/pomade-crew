import { expect, it } from "vitest";

import { STARTING_TABLE, withPick, workspaceMateCandidates } from "./models.ts";

it("a pick takes the place of its level's first model, and the rest of the table stays", () => {
  const second = { model: "haiku", effort: "low" };
  const table = { ...STARTING_TABLE, low: [{ model: "sonnet", effort: "medium" }, second] as const };
  const pick = { model: "opus", effort: "high" };
  expect(withPick(table, "low", pick)).toEqual({ ...STARTING_TABLE, low: [pick, second] });
});

it("the First Mate of the workspace takes its own model, then Simple's and Normal's, each once", () => {
  const models = (saved: Parameters<typeof workspaceMateCandidates>[0], table = STARTING_TABLE): string[] => workspaceMateCandidates(saved, table).map(({ model, effort }) => `${model} ${effort}`);
  expect(models(null)).toEqual(["haiku low", "sonnet medium", "opus medium"]);
  expect(models({ model: "sonnet", effort: "high" })).toEqual(["sonnet high", "opus medium"]);
  expect(models("rubbish", { ...STARTING_TABLE, low: [{ model: "haiku", effort: "low" }], medium: [{ model: "haiku", effort: "high" }] })).toEqual(["haiku low"]);
});
