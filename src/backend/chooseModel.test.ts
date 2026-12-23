// What a crewmate is started on: each rule, against an Agents app the tests script.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it } from "vitest";

import { CREWMATE_AGENTS_KEY, type Level, MODEL_TABLE_KEY } from "../tasks/models.ts";
import { modelTexts } from "../tasks/modelTexts.ts";
import { MODELS_CHOOSE, ROSTER_OPTIONS } from "../tasks/projectRoster.ts";
import { type AgentsApp, agentsApp, refusal, rosterAgent, rosterModel } from "./agentsApp.fixture.ts";
import { type Chosen, chooseModel, type Wanted, levelOf } from "./chooseModel.ts";

/** Wednesday, ten in the morning on this computer's clock. */
const NOW = new Date(2026, 0, 7, 10).getTime();
const at = (day: number, hour: number): string => new Date(2026, 0, day, hour).toISOString();

type Given = { app?: AgentsApp; saved?: Record<string, JsonValue>; paused?: number[] };
const choose = ({ app = agentsApp(), saved = {}, paused = [] }: Given, wanted: Partial<Wanted> = {}): Promise<Chosen> =>
  chooseModel(
    {
      host: {
        state: { get: <T extends JsonValue>(key: string) => Promise.resolve((saved[key] ?? null) as T | null) },
        apps: {
          call: async <T extends JsonValue>(_app: string, method: string, params: JsonValue = {}) => {
            const handler = app.api[method];
            if (!handler) throw new HostError("app-absent", "it is off");
            return (await handler(params, { from: "pomade-crew" })) as T;
          },
        },
      },
      say: () => {},
      now: () => NOW,
      pause: (ms) => {
        paused.push(ms);
        return Promise.resolve();
      },
    },
    { projectId: "quizlab", level: "high", ...wanted },
  );
const ticked = (...ids: string[]): Record<string, JsonValue> => ({ [CREWMATE_AGENTS_KEY]: ids });
const refused = (chosen: Chosen): string => (chosen.ok ? "started" : chosen.reason);
const why = (chosen: Chosen): string | undefined => (chosen.ok ? chosen.runsOn.why : chosen.reason);

describe("the level a call asks for", () => {
  it.each([
    [{}, "medium"],
    [{ intelligence: "low" }, "low"],
    [{ intelligence: "premium" }, undefined],
    [{ intelligence: "premium", premium_ask: false }, undefined],
    [{ intelligence: "premium", premium_ask: true }, "premium"],
    [{ premium_ask: true }, "premium"],
    [{ intelligence: "low", premium_ask: true }, "premium"],
  ] as const)("of %j is %s", (params, level) => {
    expect(levelOf(params)).toBe(level);
  });
});

describe("a level's own model", () => {
  it.each<[Level, string, string]>([
    ["low", "sonnet", "medium"],
    ["medium", "opus", "medium"],
    ["high", "fable", "medium"],
    ["premium", "fable", "xhigh"],
  ])("of %s is %s at %s, with nothing to explain", async (level, model, effort) => {
    const app = agentsApp();
    expect(await choose({ app }, { level })).toEqual({ ok: true, runsOn: { agentId: "claude", level, model, effort } });
    expect(app.rosterOf).toEqual([{ project: "quizlab" }]);
    expect(app.asked).toEqual([{ project: "quizlab", model, agents: ["claude"] }]);
  });

  it("is the one the user saved", async () => {
    expect(await choose({ saved: { [MODEL_TABLE_KEY]: { high: [{ model: "haiku", effort: "low" }] } } })).toMatchObject({ runsOn: { model: "haiku", effort: "low" } });
  });

  it("starts though nobody knows what is left, and says so", async () => {
    const app = agentsApp();
    app.answers.fable = [{ chosen: true, agent: "claude", band: "unknown", leftPercent: null }];
    expect(await choose({ app })).toEqual({ ok: true, runsOn: { agentId: "claude", level: "high", model: "fable", effort: "medium", why: modelTexts.notKnown } });
  });
});

describe("a model that is used up", () => {
  it.each<[Level, string[], string]>([
    ["low", ["sonnet"], "opus"],
    ["low", ["sonnet", "opus"], "fable"],
    ["medium", ["opus"], "sonnet"],
    ["high", ["fable"], "opus"],
  ])("at %s with %j spent gives way to %s", async (level, spent, model) => {
    const app = agentsApp();
    for (const each of spent) app.answers[each] = [refusal("used-up")];
    expect(await choose({ app }, { level })).toMatchObject({ ok: true, runsOn: { model, level } });
    expect(app.asked.map((each) => each.model)).toEqual([...spent, model]);
  });

  it("is named with its reset, and the model comes with the effort of the level it is from", async () => {
    const app = agentsApp();
    app.answers.fable = [refusal("used-up", at(7, 18))];
    const saved = { [MODEL_TABLE_KEY]: { medium: [{ model: "opus", effort: "high" }] } };
    expect(await choose({ app, saved })).toEqual({
      ok: true,
      runsOn: { agentId: "claude", level: "high", model: "opus", effort: "high", why: "Fable is used up until 18:00, so it runs on the model of the level Normal." },
    });
  });

  it("is said to be back by the whole minute after its reset, never before it", async () => {
    const app = agentsApp();
    app.answers.fable = [refusal("used-up", new Date(2026, 0, 7, 18, 46, 30).toISOString())];
    expect(why(await choose({ app }))).toContain("until 18:47");
  });

  it("at On demand gives way to none", async () => {
    const app = agentsApp();
    app.answers.fable = [refusal("used-up", at(9, 7))];
    expect(refused(await choose({ app }, { level: "premium" }))).toBe(
      "No model is left for a task of the level On demand: Fable is used up until Friday at 07:00. This level takes no other model in its place. The first is back Friday at 07:00. Crew does not start the crewmate by itself then: make the call again.",
    );
    expect(app.asked).toHaveLength(1);
  });

  it("with every other one stops the start, with the earliest reset that is known", async () => {
    const app = agentsApp();
    app.answers.sonnet = [refusal("used-up")];
    app.answers.opus = [refusal("used-up", at(20, 9))];
    app.answers.fable = [refusal("used-up", at(8, 9))];
    expect(refused(await choose({ app }, { level: "low" }))).toBe(
      "No model is left for a task of the level Simple: Sonnet is used up; Opus is used up until Tuesday 20 January at 09:00; Fable is used up until Thursday at 09:00. The first is back Thursday at 09:00. Crew does not start the crewmate by itself then: make the call again.",
    );
    for (const model of ["sonnet", "opus", "fable"]) app.answers[model] = [refusal("used-up", "soon")];
    expect(refused(await choose({ app }, { level: "low" }))).toContain("When one is back is not known.");
  });
});

describe("with every model used up, an agent whose automatic starts are off", () => {
  const off = (agent: string) => rosterAgent(agent, { blocked: { code: "none-automatic", resetsAt: null, reason: "It is off." } });
  const spent = async (app: AgentsApp, ...ids: string[]): Promise<string> => {
    app.answers = { fable: [refusal("used-up", at(7, 18))], opus: [refusal("used-up")] };
    return refused(await choose({ app, saved: ticked(...ids) }));
  };

  it("is named when it is ticked, with where it is switched on", async () => {
    expect(await spent(agentsApp([rosterAgent("claude"), off("nora")]), "claude", "nora")).toContain(
      "`nora` may have room, but Crew starts no crewmate on it: “Allow automatic starts” is off for its account. The captain can switch that on in the Agents app's settings.",
    );
    expect(await spent(agentsApp([rosterAgent("claude"), off("nora"), off("liam")]), "claude", "nora", "liam")).toContain("`nora`, `liam` may have room, but Crew starts no crewmate on them");
  });

  it("is not named when it is not ticked", async () => {
    expect(await spent(agentsApp([rosterAgent("claude"), off("nora")]), "claude")).not.toContain("nora");
  });
});

describe("any other refusal", () => {
  it.each(["none-automatic", "not-signed-in", "not-in-project", "settings-unusable", "unknown-model", "a-new-one"])("%s stops the start with its reason", async (code) => {
    const app = agentsApp();
    app.answers.fable = [refusal(code)];
    expect(refused(await choose({ app }))).toBe(`No crewmate may start on Fable now. It is ${code}.`);
    expect(app.asked).toHaveLength(1);
  });

  it("not-read-yet is asked again until it is read", async () => {
    const [app, paused] = [agentsApp(), [] as number[]];
    app.answers.fable = [refusal("not-read-yet"), refusal("not-read-yet"), { chosen: true, agent: "claude", band: "room", leftPercent: 5 }];
    const chosen = await choose({ app, paused });
    expect(chosen).toMatchObject({ ok: true, runsOn: { model: "fable" } });
    expect(why(chosen)).toBeUndefined();
    expect(paused).toEqual([1000, 1000]);
  });

  it("not-read-yet that stays so is a limit nobody knows", async () => {
    const [app, paused] = [agentsApp(), [] as number[]];
    app.answers.fable = [refusal("not-read-yet")];
    expect(await choose({ app, paused })).toMatchObject({ ok: true, runsOn: { agentId: "claude", model: "fable", effort: "medium", why: modelTexts.notKnown } });
    expect(paused).toHaveLength(4);
  });
});

describe("a model or an effort the project roster does not have", () => {
  const only = (...models: ReturnType<typeof rosterModel>[]): AgentsApp => agentsApp([rosterAgent("claude", { models })]);

  it("counts as used up, with no reset", async () => {
    const gone = only(rosterModel("opus"));
    expect(why(await choose({ app: gone }))).toBe("Fable is not offered any more, so it runs on the model of the level Normal.");
    expect(gone.asked.map(({ model }) => model)).toEqual(["opus"]);
    expect(why(await choose({ app: only(rosterModel("fable", ["low"]), rosterModel("opus")) }))).toBe("Fable does not take the effort Medium any more, so it runs on the model of the level Normal.");
    const none = refused(await choose({ app: only(rosterModel("haiku")) }));
    expect(none).toContain("Fable is not offered any more; Opus is not offered any more. The captain chooses the model of each level in Crew's settings.");
    expect(none).not.toContain("back");
  });

  it("starts with the saved effort when the efforts or the models are not known, and with none when there are none", async () => {
    expect(await choose({ app: only(rosterModel("fable", null)) })).toMatchObject({ runsOn: { model: "fable", effort: "medium" } });
    expect(await choose({ app: agentsApp([rosterAgent("claude", { models: null })]) })).toMatchObject({ runsOn: { model: "fable", effort: "medium" } });
    expect(await choose({ app: only(rosterModel("fable", [])) })).toEqual({ ok: true, runsOn: { agentId: "claude", level: "high", model: "fable" } });
  });

  it("is looked for agent by agent", async () => {
    const app = agentsApp([rosterAgent("claude", { models: [rosterModel("fable", ["low"])] }), rosterAgent("nora", { models: [rosterModel("fable", [])] }), rosterAgent("liam", { models: [rosterModel("opus")] })]);
    expect(await choose({ app, saved: ticked("claude", "nora", "liam") })).toEqual({ ok: true, runsOn: { agentId: "nora", level: "high", model: "fable" } });
    expect(app.asked).toEqual([{ project: "quizlab", model: "fable", agents: ["nora"] }]);
  });
});

describe("the agents", () => {
  it("are those ticked that are Claude's and in the project", async () => {
    const app = agentsApp();
    app.answers.fable = [{ chosen: true, agent: "nora", band: "room", leftPercent: 80 }];
    expect(await choose({ app, saved: ticked("gone", "codex", "nora", "claude") })).toMatchObject({ runsOn: { agentId: "nora" } });
    expect(app.asked[0]?.agents).toEqual(["claude", "nora"]);
  });

  it("have to be chosen in the settings", async () => {
    const app = agentsApp();
    expect(refused(await choose({ app, saved: ticked() }))).toBe(modelTexts.noneAllowed);
    const none = refused(await choose({ app, saved: ticked("gone", "codex") }));
    expect(none).toContain("(`gone`, `codex`)");
    expect(none).toContain("in Crew's settings");
    expect(app.asked).toEqual([]);
  });

  it("are the one the caller named, ticked or not", async () => {
    const app = agentsApp();
    app.answers.fable = [refusal("used-up")];
    expect(await choose({ app, saved: ticked() }, { agentId: "nora" })).toMatchObject({ runsOn: { agentId: "nora", model: "opus" } });
    expect(app.asked.map(({ agents }) => agents)).toEqual([["nora"], ["nora"]]);
    expect(refused(await choose({ app }, { agentId: "gone" }))).toContain("This project does not offer an agent `gone`. It offers `claude`, `nora`, `codex`.");
  });

  it("run on their own model when they are not Claude's", async () => {
    const app = agentsApp();
    expect(await choose({ app }, { agentId: "codex" })).toEqual({ ok: true, runsOn: { agentId: "codex", level: "high", why: modelTexts.notClaude } });
    expect(app.asked).toEqual([]);
  });
});

describe("an Agents app that does not say", () => {
  const without = (method: string, answer?: JsonValue): AgentsApp => {
    const app = agentsApp();
    if (answer === undefined) delete app.api[method];
    else app.api[method] = () => answer;
    return app;
  };

  it.each([
    ["is off", without(ROSTER_OPTIONS)],
    ["answers something else", without(ROSTER_OPTIONS, { agents: "all" })],
    ["does not choose", without(MODELS_CHOOSE)],
    ["chooses something else", without(MODELS_CHOOSE, { chosen: "yes" })],
    ["chooses an agent nobody asked about", without(MODELS_CHOOSE, { chosen: true, agent: "codex", band: "room", leftPercent: 9 })],
  ])("and %s: the level's own model, on the default agent, and the caller is told", async (_what, app) => {
    expect(await choose({ app, saved: ticked("nora", "claude") })).toEqual({ ok: true, runsOn: { agentId: "claude", level: "high", model: "fable", effort: "medium", why: modelTexts.notChecked } });
    expect(await choose({ app, saved: ticked("nora") })).toMatchObject({ runsOn: { agentId: "nora", model: "fable" } });
    expect(refused(await choose({ app, saved: ticked() }))).toBe(modelTexts.noneAllowed);
  });

  it("starts a named agent on the level's model only when it is known to be Claude's", async () => {
    const off = without(ROSTER_OPTIONS);
    expect(await choose({ app: off, saved: ticked() }, { agentId: "claude" })).toMatchObject({ runsOn: { agentId: "claude", model: "fable" } });
    expect(await choose({ app: off, saved: ticked("nora") }, { agentId: "nora" })).toMatchObject({ runsOn: { agentId: "nora", model: "fable" } });
    expect(await choose({ app: off }, { agentId: "codex" })).toEqual({ ok: true, runsOn: { agentId: "codex", level: "high", why: modelTexts.providerNotKnown } });
  });

  it("goes on from where it stopped answering", async () => {
    const app = agentsApp();
    app.answers = { fable: [refusal("used-up")], opus: [{ chosen: "yes" }] };
    expect(await choose({ app })).toMatchObject({ runsOn: { model: "opus", why: `Fable is used up, so it runs on the model of the level Normal. ${modelTexts.notChecked}` } });
  });
});
