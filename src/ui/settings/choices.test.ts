import { describe, expect, it } from "vitest";

import { STARTING_TABLE } from "../../tasks/models";
import type { ProjectRoster, RosterAgentOption } from "../../tasks/projectRoster";
import { effortFor, modelName, modelsToChoose, withPick } from "./choices";

const agent = (id: string, models: string[] | null, provider = "claude"): RosterAgentOption => ({
  agent: id,
  name: id,
  provider,
  account: null,
  blocked: null,
  models: models && models.map((model) => ({ model, name: `The ${model}`, efforts: null, blocked: null, leftPercent: null })),
});
const roster: ProjectRoster = { agents: [agent("codex", ["gpt"], "codex"), agent("a", ["haiku", "opus"]), agent("b", ["opus", "fable"]), agent("c", null)], accounts: [] };

describe("the models to choose from", () => {
  const ids = (ticked: string[]) => modelsToChoose(roster, ticked).models.map(({ model }) => model);
  it("are those of the ticked agents, each once and in their order", () => {
    expect(ids(["b", "a"])).toEqual(["haiku", "opus", "fable"]);
    expect(ids(["b"])).toEqual(["opus", "fable"]);
  });
  it("are those of every Claude agent while no ticked one is there", () => {
    for (const ticked of [[], ["gone"], ["codex"]]) expect(ids(ticked)).toEqual(["haiku", "opus", "fable"]);
  });
  it("are complete once each of the agents told its models", () => {
    expect(modelsToChoose(roster, ["a", "b"]).complete).toBe(true);
    expect(modelsToChoose(roster, ["a", "c"]).complete).toBe(false);
    expect(modelsToChoose({ agents: [], accounts: [] }, ["a"]).complete).toBe(false);
  });
  it("are named as the Agents app names them, and one it does not have by its id", () => {
    expect(modelName(roster, "fable")).toBe("The fable");
    expect(modelName(roster, "opus-9")).toBe("Opus-9");
    expect(modelName(undefined, "fable")).toBe("Fable");
  });
});

describe("the effort of a newly picked model", () => {
  it.each([
    ["the one set, when the model takes it", ["low", "xhigh"], "xhigh", "xhigh"],
    ["the nearest it takes", ["low", "medium", "high"], "max", "high"],
    ["the lighter of two as near", ["low", "high"], "medium", "low"],
    ["the lightest, when nothing tells which is near", ["low", "high"], "ultra", "low"],
    ["the one set, when the model has no reasoning setting", [], "high", "high"],
    ["the one set, when its efforts are not known", null, "high", "high"],
  ])("is %s", (_, efforts, wanted, gets) => {
    expect(effortFor(efforts, wanted)).toBe(gets);
  });
});

it("a pick takes the place of its level's first model, and the rest of the table stays", () => {
  const second = { model: "haiku", effort: "low" };
  const table = { ...STARTING_TABLE, low: [{ model: "sonnet", effort: "medium" }, second] as const };
  const pick = { model: "opus", effort: "high" };
  expect(withPick(table, "low", pick)).toEqual({ ...STARTING_TABLE, low: [pick, second] });
});
