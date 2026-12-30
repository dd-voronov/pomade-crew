import { expect, it } from "vitest";

import { APP_ID } from "../../app.ts";
import type { EngineCrewFacts } from "../../engine/contract.ts";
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

/** A lead with three crewmates and one that finished; `fees` runs a program. */
function team() {
  const world = crew(
    { ...SHIPPING, id: "lead", key: "SHOP-1", activity: "idle", waits: [] },
    { ...SHIPPING, id: "fees", key: "SHOP-2", waits: [] },
    { ...SHIPPING, id: "taxes", key: "SHOP-3", activity: "idle", waits: [{ kind: "checks", label: "Checks" }] },
    { ...SHIPPING, id: "later", key: "SHOP-4", status: "open", activity: null, startedAt: null, blockedBy: ["SHOP-3"] },
  );
  const facts = (id: string, more: Partial<EngineCrewFacts> = {}): void => {
    world.engine.tasks[id] = { key: id, title: `Do ${id}`, project: "r-shop", closed: false, works: false };
    world.engine.crew.set(id, { id, key: id, title: `Do ${id}`, status: "active", createdAt: 1, startedAt: 2, ...(id === "lead" ? {} : { lead: "lead" }), cost: { ownUsd: 1, totalUsd: 2, limitUsd: 50 }, ...more });
  };
  facts("lead", { crew: ["old", "fees", "taxes", "later"], plan: { done: 1, of: 4 }, cost: { ownUsd: 1, totalUsd: 9, limitUsd: 200 } });
  facts("old", { status: "done" });
  facts("fees", { plan: { done: 2, of: 3, now: "Two fees" }, programs: [{ id: "p", name: "Read all", parts: 6, done: 4 }], said: "I look." });
  facts("taxes");
  facts("later", { status: "open", startedAt: null });
  const change = (id: string, more: object): void => void Object.assign(world.engine.board.find((task) => task.id === id) ?? {}, more);
  const state = async () => (await world.read("lead")).task.team?.state;
  return { ...world, facts, change, state };
}

it("tells of a team lead its crew, each with its state and its line, and what it costs of its limit", async () => {
  const { read } = team();
  const { task, crew: members } = await read("lead");
  expect(task).toMatchObject({ role: "lead", plan: { done: 1, of: 4 }, cost: { ownUsd: 1, totalUsd: 9, limitUsd: 200 } });
  expect(task).not.toHaveProperty("lead", expect.anything());
  expect(task.team).toEqual({ state: "waits-for-crew", size: 3, atWork: 1, needYou: 0, done: 1 });
  expect(members).toEqual([
    { id: "old", key: "old", title: "Do old", state: "done", costUsd: 2 },
    { id: "fees", key: "fees", title: "Do fees", state: "working", line: "Two fees", plan: { done: 2, of: 3 }, programs: [{ id: "p", name: "Read all", parts: 6, done: 4 }], costUsd: 2 },
    { id: "taxes", key: "taxes", title: "Do taxes", state: "waits", line: "waits for its checks", costUsd: 2 },
    { id: "later", key: "later", title: "Do later", state: "queued", line: "starts once SHOP-3 is done", costUsd: 2 },
  ]);
});

it("tells of one of its crew who leads it and which program it runs", async () => {
  const { task, crew: members } = await team().read("fees");
  expect(task).toMatchObject({ lead: "lead", programs: [{ name: "Read all", parts: 6, done: 4 }], cost: { totalUsd: 2, limitUsd: 50 } });
  expect(task).not.toHaveProperty("role");
  expect(task).not.toHaveProperty("team");
  expect(members).toBeUndefined();
});

// The Owner's ask: to see which agent started an agent.
it("names who started a task and who wrote it down, each with its own project", async () => {
  const { facts, read } = team();
  facts("fees", { started: { is: "mate" }, filed: { is: "crewmate", task: { id: "taxes", key: "SHOP-3", title: "Do taxes" } } });
  const { task } = await read("fees");
  expect(task).toMatchObject({ started: { is: "mate" }, filed: { is: "crewmate", task: { id: "taxes", key: "SHOP-3", title: "Do taxes", projectId: (await read("taxes")).task.projectId } } });
});

it("says who is a specialist, and which of a crew was paused with its lead and not by itself", async () => {
  const { engine, facts, read } = team();
  facts("fees", { specialist: "tax-advisor" });
  engine.waiting = [{ lane: "fees", crashed: false, held: "paused" }, { lane: "taxes", crashed: false, held: "paused", own: true }, { lane: "lead", crashed: false, held: "paused" }];
  expect(await read("fees")).toMatchObject({ task: { specialist: "tax-advisor" }, held: { state: "paused", withLead: true } });
  for (const id of ["taxes", "lead"]) expect((await read(id)).held).not.toHaveProperty("withLead");
  engine.waiting = [{ lane: "fees", crashed: false }];
  expect((await read("fees")).held).toMatchObject({ state: "cut-off" });
  expect((await read("fees")).held).not.toHaveProperty("withLead");
});

it("has one state for a team lead", async () => {
  const { engine, facts, change, state } = team();
  const spent = { ownUsd: 1, totalUsd: 200, limitUsd: 200, heldBy: "lead" };
  change("lead", { waitingCardId: "c1" });
  expect(await state()).toBe("needs-you");
  change("lead", { waitingCardId: null, activity: "running" });
  expect(await state()).toBe("working");
  facts("lead", { crew: ["fees"], cost: spent });
  expect(await state()).toBe("at-limit");
  engine.waiting = [{ lane: "lead", crashed: false, held: "paused" }];
  expect(await state()).toBe("paused");
  engine.waiting = [];
  facts("lead", { crew: ["old"] });
  change("lead", { activity: "idle" });
  expect(await state()).toBe("idle");
  // Its test card is no question like another: nothing is stuck while the Owner tests.
  facts("lead", { crew: ["old"], waitsForTest: true });
  change("lead", { waitingCardId: "c2" });
  expect(await state()).toBe("waits-for-test");
});

it("counts who needs the Owner, and once what the lead's own limit holds", async () => {
  const { read, facts, change } = team();
  change("taxes", { waits: [], waitingCardId: "c1" });
  facts("fees", { cost: { ownUsd: 50, totalUsd: 50, limitUsd: 50, heldBy: "fees" } });
  expect((await read("lead")).task.team).toMatchObject({ state: "waits-for-crew", atWork: 0, needYou: 2 });
  facts("fees", { cost: { ownUsd: 50, totalUsd: 50, limitUsd: 50, heldBy: "lead" } });
  expect((await read("lead")).task.team).toMatchObject({ needYou: 1 });
});

it("asks the engine's board only for a team lead", async () => {
  const { engine, read } = team();
  await read("fees");
  expect(engine.asked.map(([request]) => request)).not.toContain("inf:tasks:board");
  await read("lead");
  expect(engine.asked.filter(([request]) => request === "inf:tasks:board")).toHaveLength(1);
});
