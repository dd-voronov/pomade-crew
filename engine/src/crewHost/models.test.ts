import type { AccountLimit } from "@core/accounts/hostAccount";
import { ModelSlots } from "@core/routing/modelSlots";
import { openInMemoryDatabase } from "@core/storage/db";
import { SettingsStore } from "@core/storage/settingsStore";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EngineModels, EngineRoom } from "../../../src/engine/contract";
import { limitOf } from "./limits";
import { crewModels, effortOf, servedFor } from "./models";

const SERVED = [
  "claude-fable-5-2",
  "claude-opus-5-5",
  "claude-opus-5-6",
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
];

type Table = ReturnType<EngineModels["table"]>;
const TABLE: Table = {
  levels: {
    low: { model: "sonnet", effort: "medium" },
    medium: { model: "opus[1m]", effort: "medium" },
    high: { model: "fable", effort: "medium" },
    premium: { model: "fable", effort: "max" },
  },
  firstmate: { model: "fable", effort: "high" },
  fallback: { low: ["medium", "high"], medium: ["low"], high: ["medium"], premium: [] },
};

describe("Crew's choice of models in a core", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const made = () => {
    let table: Table = TABLE;
    let changed = () => {};
    let served = SERVED;
    let read = true;
    const room = vi.fn(async (): Promise<EngineRoom | undefined> => undefined);
    const settings = new SettingsStore(openInMemoryDatabase());
    const reasoningCapabilities = { levels: ["low", "medium", "high", "xhigh"] as const };
    const slots = new ModelSlots({
      settings,
      accounts: () => [
        {
          accountId: "acct_crew",
          accountLabel: "Crew",
          providerId: CLAUDE_PROVIDER_ID,
          models: served.map((id) => ({
            provider: CLAUDE_PROVIDER_ID,
            id,
            reasoningCapabilities: { levels: [...reasoningCapabilities.levels] },
          })),
        },
      ],
      quotaModels: () => undefined,
    });
    // What the core puts there by itself, for each model it has not seen.
    slots.reconcile();
    const applyModelSetting = vi.fn(async (model: { provider: string; id: string } | null) =>
      settings.setFirstmateModel(model),
    );
    const refresh = vi.fn(async () => undefined);
    const heard: AccountLimit[] = [];
    const said: string[] = [];
    const models = crewModels(
      {
        table: () => table,
        room,
        onChange: (hear) => {
          changed = hear;
        },
      },
      (words) => said.push(words),
    );
    models.follow(
      { slots, settings, firstmate: { applyModelSetting }, quota: { refresh }, servedModels: { read: () => (read ? { models: [], at: 0 } : undefined) } } as never,
      (limit) => heard.push(limit),
      (work) => work(),
    );
    const placed = () =>
      Object.fromEntries(
        served.flatMap((id) => {
          const ref = { provider: CLAUDE_PROVIDER_ID, id };
          return slots
            .slotsOf(ref)
            .map((slot) => [slot, `${id} ${slots.reasoningChoice(ref, slot) ?? "its own"}`]);
        }),
      );
    return {
      models,
      room,
      heard,
      said,
      refresh,
      placed,
      settings,
      set: (next: Table) => {
        table = next;
        changed();
      },
      serve: (ids: string[], theAccountsOwn = true) => {
        served = ids;
        read = theAccountsOwn;
        models.look();
      },
    };
  };

  it("finds the served model a name stands for", () => {
    expect(servedFor("opus", SERVED)).toBe("claude-opus-5-6");
    expect(servedFor("opus[1m]", SERVED)).toBe("claude-opus-5-6");
    expect(servedFor("claude-opus-5-5", SERVED)).toBe("claude-opus-5-5");
    expect(servedFor("claude-opus-4-1", SERVED)).toBe("claude-opus-5-6");
    expect(servedFor("opus", ["claude-opus-5-10", "claude-opus-5-9"])).toBe("claude-opus-5-10");
    expect(servedFor("opus", ["claude-opus-5-5-20260901", "claude-opus-5-5"])).toBe(
      "claude-opus-5-5",
    );
    expect(servedFor("mythos", SERVED)).toBeUndefined();
    expect(effortOf("max")).toBe("xhigh");
    expect(effortOf("ultra")).toBeUndefined();
  });

  it("puts the table in the core's levels, one model at each, and its row on the first mate", () => {
    const { placed, settings, models } = made();
    expect(placed()).toEqual({
      low: "claude-sonnet-5-5 medium",
      medium: "claude-opus-5-6 medium",
      high: "claude-fable-5-2 medium",
      premium: "claude-fable-5-2 xhigh",
    });
    expect(settings.getFirstmateModel()?.id).toBe("claude-fable-5-2");
    expect(models.routing.firstmateEffort()).toBe("high");
    expect(models.routing.levels("medium")).toEqual(["medium", "low"]);
    expect(models.routing.levels("premium")).toEqual(["premium"]);
  });

  it("follows a changed row and a changed list of served models", () => {
    const { placed, settings, models, set, serve, said } = made();
    const low = { model: "haiku", effort: "low" };
    set({ ...TABLE, levels: { ...TABLE.levels, low }, firstmate: { model: "opus", effort: "low" } });
    expect(placed()).toMatchObject({ low: "claude-haiku-5-5 low" });
    expect(settings.getFirstmateModel()?.id).toBe("claude-opus-5-6");
    expect(models.routing.firstmateEffort()).toBe("low");
    serve(SERVED.filter((id) => id !== "claude-opus-5-6" && id !== "claude-haiku-5-5"));
    expect(placed()).toMatchObject({ medium: "claude-opus-5-5 medium" });
    expect(said).toEqual(["the account does not serve haiku"]);
  });

  it("leaves the first mate on its model until the account's own list is read", () => {
    const { settings, set, serve } = made();
    const on = () => settings.getFirstmateModel()?.id;
    set({ ...TABLE, firstmate: { model: "opus", effort: "low" } });
    const older = SERVED.filter((id) => id !== "claude-opus-5-6");
    serve(older, false);
    expect(on()).toBe("claude-opus-5-6");
    set({ ...TABLE, firstmate: { model: "sonnet", effort: "low" } });
    expect(on()).toBe("claude-sonnet-5-5");
    set({ ...TABLE, firstmate: { model: "opus", effort: "low" } });
    serve(SERVED);
    expect(on()).toBe("claude-opus-5-6");
    serve(older);
    expect(on()).toBe("claude-opus-5-5");
  });

  it("lays what is used up over the readings until its reset, and takes it off when there is room", async () => {
    const { models, room, heard, refresh } = made();
    const resetsAt = Date.now() + 3_600_000;
    room.mockResolvedValue({ used: [{ model: "fable", resetsAt }] });
    await models.routing.ready();
    const at = (windowId: string) =>
      heard.flatMap((limit) =>
        "reading" in limit && limit.reading.windowId === windowId ? [limit.reading] : [],
      );
    expect(at("model:fable")).toEqual([{ status: "rejected", windowId: "model:fable", resetsAt }]);
    // What an earlier run of the core laid there does not stay.
    expect(at("model:opus")).toEqual([{ status: "allowed", windowId: "model:opus" }]);
    expect(refresh).toHaveBeenCalled();

    heard.length = 0;
    await models.routing.ready();
    expect(heard).toEqual([]);

    // Nobody starts anything: it is asked about again all the same.
    room.mockResolvedValue({ used: [] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(heard.map((limit) => "reading" in limit && limit.reading)).toEqual([
      { status: "allowed", windowId: "model:fable" },
    ]);
    const asked = room.mock.calls.length;
    // Once more after a lift, for a start that was being weighed at that moment.
    refresh.mockClear();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(room).toHaveBeenCalledTimes(asked);
    models.stop();
  });

  it("has the first mate on Normal's row while its own model is used up", async () => {
    const { models, room, settings } = made();
    const on = () => [settings.getFirstmateModel()?.id, models.routing.firstmateEffort()];
    const resetsAt = Date.now() + 3_600_000;
    room.mockResolvedValue({ used: [{ model: "fable", resetsAt }] });
    await models.routing.ready();
    expect(on()).toEqual(["claude-opus-5-6", "medium"]);
    room.mockResolvedValue({
      used: [
        { model: "fable", resetsAt },
        { model: "opus[1m]", resetsAt },
      ],
    });
    await models.routing.ready();
    expect(on()).toEqual(["claude-fable-5-2", "high"]);
    room.mockResolvedValue({ used: [{ model: "fable", resetsAt }] });
    await models.routing.ready();
    room.mockResolvedValue({ used: [] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(on()).toEqual(["claude-fable-5-2", "high"]);
    models.stop();
  });

  it("asks again at once when Crew says something changed", async () => {
    const { models, room, heard, set } = made();
    room.mockResolvedValue({ used: [{ model: "opus", resetsAt: Date.now() + 3_600_000 }] });
    await models.routing.ready();
    heard.length = 0;
    room.mockResolvedValue({ used: [] });
    set(TABLE);
    await vi.advanceTimersByTimeAsync(0);
    expect(heard.map((limit) => "reading" in limit && limit.reading.windowId)).toEqual([
      "model:opus",
    ]);
    models.stop();
  });

  it("holds back whoever weighs the models until the readings have what was laid", async () => {
    const { models, room, refresh } = made();
    let read: () => void = () => {};
    refresh.mockImplementation(
      () =>
        new Promise((resolve) => {
          read = () => resolve(undefined);
        }),
    );
    room.mockResolvedValue({ used: [{ model: "opus", resetsAt: Date.now() + 3_600_000 }] });
    const first = models.routing.ready();
    await vi.advanceTimersByTimeAsync(0);
    let weighed = false;
    const second = models.routing.ready().then(() => {
      weighed = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(weighed).toBe(false);
    read();
    await vi.advanceTimersByTimeAsync(0);
    expect(weighed).toBe(false);
    read();
    await Promise.all([first, second]);
    models.stop();
  });

  it("leaves a model alone for a while when nobody knows its reset", async () => {
    const { models, room, heard } = made();
    room.mockResolvedValue({ used: [{ model: "opus", resetsAt: null }] });
    await models.routing.ready();
    const until = heard.flatMap((limit) =>
      "reading" in limit && limit.reading.resetsAt ? [limit.reading.resetsAt] : [],
    );
    expect(until).toEqual([Date.now() + 600_000]);
    models.stop();
  });

  it("goes by the table alone when nobody can tell, and refuses work only while told to", async () => {
    const { models, room, heard, said } = made();
    await models.routing.ready();
    expect(heard).toEqual([]);
    room.mockRejectedValueOnce(new Error("gone"));
    await models.routing.ready();
    expect(said).toEqual(["the models were not looked at: Error: gone"]);
    room.mockResolvedValue({ used: [], closed: "Automatic starts are off." });
    await models.routing.ready();
    expect(models.routing.refuses()).toBe("Automatic starts are off.");
    room.mockResolvedValue(undefined);
    await models.routing.ready();
    expect(models.routing.refuses()).toBeUndefined();
    models.stop();
  });
});

describe("a core's word on the account, for Crew", () => {
  it("says which limit, whether it refuses and until when", () => {
    const reading: AccountLimit = {
      accountId: "acct_crew",
      reading: { status: "allowed_warning", windowId: "five_hour", utilization: 0.9, resetsAt: 5 },
    };
    expect(limitOf(reading)).toEqual({
      kind: "reading",
      about: "five_hour",
      refused: false,
      resetsAt: 5,
      used: 0.9,
      whole: reading,
    });
    const cut: AccountLimit = { accountId: "acct_crew", cutOff: { class: "signed_out" } };
    expect(limitOf(cut)).toEqual({
      kind: "cut-off",
      about: "signed_out",
      refused: true,
      whole: cut,
    });
    expect(limitOf({ accountId: "acct_crew", reading: { status: "allowed" } })).toBeUndefined();
  });
});
