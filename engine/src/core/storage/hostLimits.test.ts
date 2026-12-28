/** The app's limits kept by the host (`HostLimits`), at the settings and at tasks that wait. */

import { type CostLimit, DEFAULT_COST_LIMIT } from "@shared/costLimit";
import { expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { CostLimitStore } from "./costLimitStore";
import { openInMemoryDatabase } from "./db";
import { type AppLimits, followLimits, type HostLimits } from "./hostLimits";
import { SettingsStore } from "./settingsStore";
import { UsageStore } from "./usageStore";

fakeCrewTimersEachTest();

function keeping(
  start: AppLimits = { taskCost: { usd: 20 }, leadCost: { usd: 200 }, summaryPoint: 400_000 },
) {
  let now = start;
  let hear = () => {};
  const had = vi.fn();
  const limits: HostLimits = {
    now: () => now,
    save: (next) => {
      if (next.taskCost && "none" in next.taskCost) throw new Error("Not here.");
      now = { ...now, ...next };
      hear();
    },
    had,
    onChange: (each) => {
      hear = each;
    },
  };
  return { limits, had };
}

it("the settings read and save the limits at the host, and nothing here", () => {
  const db = openInMemoryDatabase();
  const { limits, had } = keeping();
  const settings = new SettingsStore(db, undefined, limits);
  expect(had).toHaveBeenCalledWith({});
  expect([settings.getTaskCostLimit(), settings.getSummaryPoint()]).toEqual([{ usd: 20 }, 400_000]);
  expect(settings.getTaskCostLimit("lead")).toEqual({ usd: 200 });
  settings.setTaskCostLimit({ usd: 12.5 });
  settings.setSummaryPoint("model");
  expect(limits.now()).toEqual({
    taskCost: { usd: 12.5 },
    leadCost: { usd: 200 },
    summaryPoint: "model",
  });
  expect(() => settings.setTaskCostLimit({ none: true })).toThrow("Not here.");
  const own = new SettingsStore(db);
  expect(own.getTaskCostLimit("lead")).toEqual(DEFAULT_COST_LIMIT);
  expect([own.getTaskCostLimit(), own.getSummaryPoint()]).toEqual([
    DEFAULT_COST_LIMIT,
    "automatic",
  ]);
});

it("the host hears at the start what was kept here before", () => {
  const db = openInMemoryDatabase();
  const before = new SettingsStore(db);
  before.setTaskCostLimit({ none: true });
  before.setSummaryPoint(150_000);
  const { limits, had } = keeping();
  new SettingsStore(db, undefined, limits);
  expect(had).toHaveBeenCalledWith({ taskCost: { none: true }, summaryPoint: 150_000 });
});

async function waiting(limit: CostLimit) {
  const crewmate = fakeCrewmate({ model: { provider: "anthropic", id: "claude-opus-5-5" } });
  const { limits } = keeping({
    taskCost: limit,
    leadCost: { usd: 200 },
    summaryPoint: "automatic",
  });
  let usage: UsageStore | undefined;
  const h = setup(crewmate, {
    costLimits: (db) => {
      usage = new UsageStore(db);
      return { store: new CostLimitStore(db), appLimit: () => limits.now().taskCost };
    },
    recordUsage: (input) => usage?.record({ ...input, at: Date.now() }),
  });
  followLimits({ limits }, () => h.supervisor.costLimits.appLimitChanged());
  const title = "Count the visitors";
  const { taskId } = await h.supervisor.intake.commission({ title, intent: intentOf(title) });
  await tick();
  const spend = (cost: number) =>
    crewmate.emit({
      type: "tool_end",
      taskId: "",
      callId: `call-${cost}`,
      toolName: "bash",
      usage: { input: 9_000, output: 300, cost },
    } as Parameters<typeof crewmate.emit>[0]);
  return { h, limits, spend, held: () => h.supervisor.costLimits.heldBy(taskId)?.limitUsd };
}

it("a new limit holds at once for a task under way, and lets one go that waits and is under it now", async () => {
  const { h, limits, spend, held } = await waiting({ usd: 50 });
  spend(15);
  await tick();
  expect(held()).toBeUndefined();
  limits.save({ taskCost: { usd: 10 } });
  expect(held()).toBeUndefined();
  spend(1);
  await tick();
  expect(held()).toBe(10);
  expect(h.supervisor.cards.snapshot()).toHaveLength(1);
  limits.save({ taskCost: { usd: 16 } });
  expect(held()).toBe(10);
  limits.save({ taskCost: { usd: 40 } });
  expect(held()).toBeUndefined();
  expect(h.supervisor.cards.snapshot()).toEqual([]);
  await h.supervisor.disposeAll();
});
