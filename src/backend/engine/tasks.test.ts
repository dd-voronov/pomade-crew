import { expect, it } from "vitest";

import { APP_ID } from "../../app.ts";
import type { ScreenTaskRead } from "../../tasks/onScreen.ts";
import { AT, fakeEngine, SHIPPING } from "./engineCards.fixture.ts";
import { taskMethods } from "./taskMethods.ts";
import type { EngineTaskWhole } from "./taskShapes.ts";

const MINUTE = 60_000;
const TASK = "9f2c1a7b";

function crew(...board: EngineTaskWhole[]) {
  const engine = fakeEngine();
  engine.board = board.length > 0 ? board : [SHIPPING];
  const handlers = taskMethods({ running: () => [engine.running], now: () => AT });
  const ask = async <T = Record<string, unknown>>(method: keyof typeof handlers, params: object = {}): Promise<T> => (await handlers[method](params as never, { from: APP_ID } as never)) as T;
  return { engine, ask, read: (task = TASK) => ask<Extract<ScreenTaskRead, { status: "ok" }>>("tasks.read", { task }) };
}

it("tells a crewmate at work by its steps, its time since the start and its session", async () => {
  const read = await crew().read();
  expect(read).toMatchObject({ status: "ok", crewmate: "working", task: { id: TASK, key: "SHOP-9", projectId: "p-shop", level: "medium", crewmate: {}, intent: { userWords: "Ask me about the fee." } }, session: { model: "claude-opus-5-6", effort: "medium", costUsd: 3.1, context: null } });
  expect(read).not.toHaveProperty("held");
  expect(read.history.at(-1)).toMatchObject({ kind: "progress", text: "Two fees", plan: [{ state: "done" }, { label: "Two fees in one order", state: "current" }, { state: "next" }] });
  // The half hour before the start is no part of it.
  expect(read.times).toMatchObject({ turnaround: 60 * MINUTE, parts: { working: 40 * MINUTE, waiting: 4 * MINUTE, idle: 0 }, unrecorded: 16 * MINUTE, reviewing: null });
});

it.each([
  [{ crashed: false }, "cut-off"],
  [{ crashed: true }, "broken"],
  [{ crashed: false, held: "paused", ending: true }, "pausing"],
  [{ crashed: false, held: "paused" }, "paused"],
  [{ crashed: false, held: "stopped", ending: true }, "stopped"],
] as const)("what waits as %o is %s", async (waits, state) => {
  const { engine, read } = crew();
  engine.waiting = [{ lane: TASK, ...waits }];
  expect((await read()).held).toMatchObject({ state });
});

it("says why a task that starts by itself has not, and nothing of one that waits for somebody", async () => {
  const open = { ...SHIPPING, status: "open", activity: null, startedAt: null } as const;
  const queued = async (more: Partial<EngineTaskWhole>) => (await crew({ ...open, ...more }).read()).queued;
  expect(await queued({ blockedBy: ["SHOP-4", "SHOP-5"] })).toBe("starts once SHOP-4 and SHOP-5 are done");
  expect(await queued({ queueWait: { line: "waits for room" } })).toBe("waits for room");
  expect(await queued({ startNotice: { reason: "Its folder is gone." } })).toBe("Its folder is gone.");
  expect(await queued({ startPolicy: "on-request" })).toBeUndefined();
});

it("says what a crewmate whose turn is over waits for", async () => {
  const { read } = crew({ ...SHIPPING, activity: "idle", waits: [{ kind: "checks", label: "Checks" }] });
  expect((await read()).history.at(-1)).toMatchObject({ text: "waits for its checks" });
});

it("lists a group's or a project's tasks in a state", async () => {
  const { ask } = crew(SHIPPING, { ...SHIPPING, id: "other", key: "SHOP-10", status: "open" });
  expect(await ask("tasks.list", { groupId: "g-shop", state: "active" })).toEqual({ tasks: [{ id: TASK, status: "ok" }] });
  expect(await ask("tasks.list", { projectId: "p-shop", state: "active" })).toEqual({ tasks: [{ id: TASK, status: "ok" }] });
  expect(await ask("tasks.list", { groupId: "g-else" })).toEqual({ tasks: [] });
  await expect(ask("tasks.list", { state: "asleep" })).rejects.toThrow("`state` is");
});

it("lists no record the engine keeps for a card of its own, which is nobody's work", async () => {
  const { ask } = crew(SHIPPING, { ...SHIPPING, id: "notice", key: "SCR-2", kind: "operation", status: "open", activity: null, startedAt: null });
  expect(await ask("tasks.list", { groupId: "g-shop", state: "open" })).toEqual({ tasks: [] });
  expect(await ask("tasks.list", { groupId: "g-shop" })).toEqual({ tasks: [{ id: TASK, status: "ok" }] });
});

it("tells work that belongs to no project from work whose project is gone", async () => {
  const { engine, read } = crew();
  engine.tasks[TASK] = { key: "SCR-3", title: "Compare", closed: false, works: false };
  expect((await read()).task.projectId).toBe("");
  engine.tasks[TASK] = { key: "GONE-1", title: "Compare", project: "r-gone", closed: false, works: false };
  expect((await read()).task.projectId).toBe("r-gone");
});

it("pauses, stops and sends on the one that is named, by its key too", async () => {
  const { engine, ask } = crew();
  expect(await ask("tasks.pause", { task: "shop-9", projectId: "p-shop" })).toEqual({ status: "paused" });
  expect(await ask("tasks.stop", { task: TASK })).toEqual({ status: "stopped" });
  expect(await ask("tasks.continue", { task: TASK })).toEqual({ status: "sent-on" });
  expect(engine.held).toEqual([["paused", TASK], ["stopped", TASK], ["on", TASK]]);
  expect(await ask("tasks.stop", { task: "SHOP-99" })).toEqual({ status: "missing" });
});

it("Continue all names the one it left out", async () => {
  const { engine, ask } = crew();
  engine.waiting = [{ lane: TASK, crashed: true }, { lane: "firstmate", crashed: false }];
  expect(await ask("tasks.continueAll", { group: "g-shop" })).toEqual({ status: "done", left: [{ key: "SHOP-9", reason: "SHOP-9 was left out: Crew stopped twice while it was at work. Send it on by itself." }] });
  expect(engine.held).toEqual([["on", undefined]]);
  expect(await ask("tasks.continueAll", { group: "g-else" })).toMatchObject({ status: "refused" });
});
