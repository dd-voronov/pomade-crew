import { CLAUDE_PROVIDER_ID as CLAUDE } from "@shared/providers";
import type { Slot } from "@shared/quota";
import type { WorkShape } from "@shared/routingPolicy";
import { describe, expect, it, vi } from "vitest";
import { fakeCrewmate, fakeCrewTimersEachTest, setup, tick } from "../../../tests/helpers/crewHarness";
import type { QuotaService } from "../quota/quotaService";
import { openInMemoryDatabase } from "../storage/db";
import { DecisionStore } from "../storage/decisionStore";
import { SettingsStore } from "../storage/settingsStore";
import type { HostRouting } from "./hostRouting";
import { ModelSlots } from "./modelSlots";
import { Router } from "./router";

fakeCrewTimersEachTest();

const OPUS = { provider: CLAUDE, id: "claude-opus-5-5" };
const FABLE = { provider: CLAUDE, id: "claude-fable-5-2" };
const HAIKU = { provider: CLAUDE, id: "claude-haiku-5-5" };
const WORK: WorkShape = { kind: "implement", intelligence: "medium" };

/** Opus at medium, Fable at high, Haiku at low, each with what is left of it. */
function routerWith(left: { opus: number; fable: number; haiku: number }, host?: HostRouting) {
  const settings = new SettingsStore(openInMemoryDatabase());
  const catalog = () => ({
    generatedAt: "now",
    models: [
      { provider: "claude", id: OPUS.id, label: "Opus", effectivePercentRemaining: left.opus },
      { provider: "claude", id: FABLE.id, label: "Fable", effectivePercentRemaining: left.fable },
      { provider: "claude", id: HAIKU.id, label: "Haiku", effectivePercentRemaining: left.haiku },
    ],
  });
  const models = [OPUS, FABLE, HAIKU];
  const slots = new ModelSlots({
    settings,
    accounts: () => [{ accountId: "a", accountLabel: "Crew", providerId: CLAUDE, models }],
    quotaModels: catalog,
  });
  const placed: [{ provider: string; id: string }, Slot][] = [
    [OPUS, "medium"],
    [FABLE, "high"],
    [HAIKU, "low"],
  ];
  for (const [model, slot] of placed)
    slots.setSlotMembership(`${model.provider}/${model.id}`, slot, true);
  return new Router({
    decisions: new DecisionStore(openInMemoryDatabase()),
    settings,
    quota: {
      latestModels: catalog,
      latest: () => undefined,
    } as unknown as QuotaService,
    availableModels: () => models,
    slots,
    ...(host ? { host } : {}),
  });
}

const HOST: HostRouting = {
  ready: async () => {},
  refuses: () => undefined,
  levels: (asked) => (asked === "medium" ? ["medium", "low"] : [asked]),
  firstmateEffort: () => undefined,
};

describe("the host's hand in which model work runs on", () => {
  it("gives the levels tried for one, in place of the app's own order", async () => {
    const left = { opus: 0, fable: 80, haiku: 80 };
    const pick = async (router: Router) =>
      router.decide("task-1", "add a row", WORK, await router.prepare())?.choice;
    expect(await pick(routerWith(left))).toEqual(FABLE);
    expect(await pick(routerWith(left, HOST))).toEqual(HAIKU);
    expect(await pick(routerWith({ ...left, haiku: 0 }, HOST))).toBeUndefined();
  });

  it("is waited for before what is left of the models is read", async () => {
    const left = { opus: 80, fable: 80, haiku: 80 };
    const router = routerWith(left, {
      ...HOST,
      ready: async () => {
        await Promise.resolve();
        left.opus = 0;
      },
    });
    expect(router.decide("task-1", "add a row", WORK, await router.prepare())?.choice).toEqual(
      HAIKU,
    );
  });

  it("stops a start with the host's words while it refuses all work", async () => {
    let refusal: string | undefined = "Automatic starts are off.";
    const router = routerWith(
      { opus: 80, fable: 80, haiku: 80 },
      { ...HOST, refuses: () => refusal },
    );
    const { supervisor } = setup(fakeCrewmate(), { realRouter: () => router });
    const place = () => supervisor.placement.routeTask("task-1", "add a row", WORK, null);
    await expect(place()).rejects.toThrow("Automatic starts are off.");
    refusal = undefined;
    expect((await place())?.choice).toEqual(OPUS);
    await tick();
    vi.clearAllTimers();
  });
});
