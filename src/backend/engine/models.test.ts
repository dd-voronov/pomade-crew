import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import { GROUP_LEADER_MODEL_KEY, MODEL_TABLE_KEY } from "../../tasks/models.ts";
import { LIMITS_LIST, MODELS_CHOOSE } from "../../tasks/projectRoster.ts";
import { agentsApp, refusal } from "../agentsApp.fixture.ts";
import { crewModels } from "./models.ts";

function world() {
  const agents = agentsApp();
  const at = {
    now: 0,
    email: "nora@example.com" as string | undefined,
    down: undefined as HostError | undefined,
    accounts: [
      { provider: "codex", email: "nora@example.com", agents: ["codex"] },
      { provider: "claude", email: "Nora@example.com", agents: ["claude", "nora"] },
      { provider: "claude", email: null, agents: ["other"] },
    ] as JsonValue[],
  };
  const state: Record<string, JsonValue> = {};
  const said: string[] = [];
  const call = vi.fn((_app: string, method: string, params: JsonValue): Promise<JsonValue> => {
    if (at.down) return Promise.reject(at.down);
    if (method === LIMITS_LIST) return Promise.resolve({ accounts: at.accounts });
    return Promise.resolve(agents.api[MODELS_CHOOSE]?.(params, { from: "pomade-crew" }) ?? null);
  });
  const host = { state: { get: (key: string) => Promise.resolve(state[key] ?? null) }, apps: { call } };
  const models = crewModels({ host: () => host as never, email: () => Promise.resolve(at.email), say: (words) => void said.push(words), now: () => at.now });
  return { agents, at, state, said, call, models };
}

describe("the crew's table", () => {
  it("starts as Settings does, the Group Leader on the model of Hard, and follows both", async () => {
    const { models, state } = world();
    const heard = vi.fn();
    models.onChange(heard);
    expect(models.table()).toMatchObject({ levels: { low: { model: "sonnet" }, high: { model: "fable" } }, firstmate: { model: "fable", effort: "medium" }, fallback: { medium: ["low"], premium: [] } });
    await models.look();
    expect(heard).not.toHaveBeenCalled();
    state[MODEL_TABLE_KEY] = { high: [{ model: "opus", effort: "high" }] };
    await models.look();
    expect(models.table()).toMatchObject({ levels: { high: { model: "opus" } }, firstmate: { model: "opus", effort: "high" } });
    state[GROUP_LEADER_MODEL_KEY] = { model: "sonnet", effort: "low" };
    // A start reads it too, should the change have been missed.
    await models.room();
    expect(models.table()).toMatchObject({ levels: { high: { model: "opus" } }, firstmate: { model: "sonnet", effort: "low" } });
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("asks about the Group Leaders' model as well, where no level has it", async () => {
    const { agents, models, state } = world();
    state[GROUP_LEADER_MODEL_KEY] = { model: "haiku", effort: "low" };
    agents.answers = { haiku: [refusal("used-up")] };
    expect(await models.room()).toEqual({ used: [{ model: "haiku", resetsAt: null }] });
  });
});

describe("what the Agents app says before a start", () => {
  it("is asked of the agents on the crew's account, each model once, and holds a few seconds for all groups", async () => {
    const { agents, at, call, models } = world();
    expect(await Promise.all([models.room(), models.room()])).toEqual([{ used: [] }, { used: [] }]);
    expect(agents.asked).toEqual(["sonnet", "opus", "fable"].map((model) => ({ model, agents: ["claude", "nora"] })));
    expect(call).toHaveBeenCalledTimes(4);
    at.now = 4999;
    await models.room();
    expect(call).toHaveBeenCalledTimes(4);
    at.now = 5000;
    await models.room();
    expect(call).toHaveBeenCalledTimes(8);
    const heard = vi.fn();
    models.onChange(heard);
    models.forget();
    expect(heard).toHaveBeenCalledTimes(1);
    await models.room();
    expect(call).toHaveBeenCalledTimes(12);
  });

  it("tells the models used up with their resets, and why nothing may start", async () => {
    const { agents, models } = world();
    agents.answers = { fable: [refusal("used-up", "2026-01-02T03:00:00Z")], opus: [refusal("used-up")], sonnet: [refusal("not-read-yet")] };
    expect(await models.room()).toEqual({
      used: [
        { model: "opus", resetsAt: null },
        { model: "fable", resetsAt: Date.parse("2026-01-02T03:00:00Z") },
      ],
    });
    agents.answers = { opus: [refusal("none-automatic")] };
    models.forget();
    expect(await models.room()).toEqual({ used: [], closed: "It is none-automatic." });
    agents.answers = { opus: [refusal("unknown-model")] };
    models.forget();
    expect(await models.room()).toEqual({ used: [] });
  });

  it("is nothing while that app is off, answers nonsense, or does not know the account, and never throws", async () => {
    const { agents, at, models, said } = world();
    at.down = new HostError("app-absent", "It is not there.");
    expect(await models.room()).toBeUndefined();
    models.forget();
    await models.room();
    expect(said).toEqual(["the Agents app was not asked for the model, Crew's table holds: It is not there."]);
    at.down = undefined;
    agents.answers = { opus: [{ chosen: "yes" }] };
    models.forget();
    expect(await models.room()).toBeUndefined();
    agents.answers = {};
    models.forget();
    expect(await models.room()).toEqual({ used: [] });
    const nobody = [undefined, "else@example.com"];
    for (const email of nobody) {
      at.email = email;
      models.forget();
      expect(await models.room()).toBeUndefined();
    }
    at.email = "nora@example.com";
    at.accounts.push({ provider: "claude", email: "nora@example.com", agents: ["claude-2"] });
    models.forget();
    expect(await models.room()).toBeUndefined();
    expect(said.join()).not.toContain("@");
  });
});
