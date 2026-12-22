// The backend's API of tasks as a caller sees it.

import type { JsonValue } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { taskService } from "./taskService.ts";
import { CALLER, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const PARAMS = { title: "Add a timer", goal: "A question closes after 30 seconds.", user_words: "Give them a clock!" };

async function service(): Promise<TaskWorld & { call: (method: string, request: JsonValue, from?: string) => Promise<JsonValue> }> {
  const world = await taskWorld();
  const now = (): number => NOW;
  const handlers = taskService({ ...world, ...crewOf(world, now), agentTabs: () => world.host.agentTabs, now });
  return {
    ...world,
    call: async (method, request, from = APP_ID) => {
      const handler = handlers[method];
      if (!handler) throw new Error(method);
      return handler(request, { from });
    },
  };
}

/** A task whose crewmate is in a tab with the session `c-1`. */
async function working(): Promise<Awaited<ReturnType<typeof service>> & { tabId: string }> {
  const world = await service();
  await world.call("tasks.start", { caller: CALLER, params: PARAMS });
  const tabId = world.fake.agentTabs.at(-1)?.tabId ?? "";
  world.fake.updateAgentTab(tabId, { state: "working" });
  return { ...world, tabId };
}

describe("another app", () => {
  it.each([
    ["tasks.start", { caller: CALLER, params: PARAMS }],
    ["tasks.send", { task: "QUIZ-1", text: "Hello" }],
    ["tasks.report", { caller: CALLER, params: { text: "The timer closes the question.", needs_firstmate: "Merge it." } }],
    ["tasks.progress", { caller: CALLER, params: { text: "Wrote the timer." } }],
    ["tasks.followup", { caller: CALLER, params: { title: "Mute the tick", goal: "The tick is quiet.", why: "It is loud." } }],
  ])("may not call %s", async (method, request) => {
    const { call, fake, tabId } = await working();
    const opened = fake.openedAgentTabs.length;
    // As the crewmate itself calls it.
    const asked = method === "tasks.start" ? request : { ...request, caller: { ...CALLER, tabId } };
    await expect(call(method, asked, "bakery-app")).rejects.toThrow("Crew alone may call");
    expect(fake.openedAgentTabs).toHaveLength(opened);
    expect(fake.sentAgentTexts).toEqual([]);
    expect(await call("tasks.read", { task: "QUIZ-1" })).toMatchObject({ history: [{ kind: "started" }] });
    expect(await call("tasks.list", {})).toMatchObject({ count: 1 });
  });

  it.each([
    ["tasks.list", {}, { count: 1 }],
    ["tasks.read", { task: "QUIZ-1" }, { status: "ok" }],
    ["tasks.query", { params: { key: "QUIZ-1" } }, { status: "answered" }],
  ])("may call %s", async (method, request, expected) => {
    const { call } = await working();
    expect(await call(method, request, "bakery-app")).toMatchObject(expected);
  });
});

describe("tasks.start", () => {
  it("starts the crewmate in the project the caller's tab is in now", async () => {
    const { call, fake } = await service();
    fake.updateAgentTab(CALLER.tabId, { projectId: "bakery" });
    expect(await call("tasks.start", { caller: CALLER, params: PARAMS })).toMatchObject({ status: "started" });
    expect(fake.openedAgentTabs).toMatchObject([{ projectId: "bakery" }]);
    expect(await call("tasks.read", { task: "BAKE-1" })).toMatchObject({ times: { startedAt: NOW, closedAt: null, turnaround: 0, parts: { working: 0 }, reviewing: 0 } });
    expect(await call("tasks.read", { task: "BAKE-1" })).toMatchObject({ task: { startedBy: { tabId: CALLER.tabId, sessionId: "s-1" } } });
  });

  it("refuses a call that is not a start's", async () => {
    const { call } = await service();
    expect(await call("tasks.start", { caller: CALLER, params: { title: "Add a timer" } })).toMatchObject({ status: "invalid", message: expect.stringContaining("goal") });
    expect(await call("tasks.start", { caller: CALLER, params: { ...PARAMS, rigor: "sloppy" } })).toMatchObject({ status: "invalid" });
    await expect(call("tasks.start", { params: PARAMS })).rejects.toThrow("caller is missing");
  });
});

it("tasks.list tells what each crewmate does now, and refuses a state there is not", async () => {
  const { call, fake, tabId } = await working();
  expect(await call("tasks.list", { caller: CALLER, state: "active" })).toMatchObject({ count: 1, tasks: [{ key: "QUIZ-1", crewmate: "working" }] });
  fake.closeAgentTab(tabId);
  expect(await call("tasks.list", {})).toMatchObject({ tasks: [{ crewmate: "closed" }] });
  expect(await call("tasks.list", { projectId: "bakery" })).toMatchObject({ count: 0 });
  await expect(call("tasks.list", { state: "asleep" })).rejects.toThrow("state is one of open, active, done, dropped");
});

it("tasks.read finds a key in the caller's project first, and tells two of one key apart", async () => {
  const world = await working();
  putTask(world, taskRecord({ projectId: "bakery" }));
  expect(await world.call("tasks.read", { task: "quiz-1", caller: CALLER })).toMatchObject({ status: "ok", task: { projectId: "quizlab" }, crewmate: "working", delivery: null });
  expect(await world.call("tasks.read", { task: "QUIZ-1" })).toMatchObject({ status: "several", ids: expect.arrayContaining(["0a1b2c3d"]) });
  expect(await world.call("tasks.read", { task: "0a1b2c3d", caller: CALLER })).toMatchObject({ status: "ok", task: { projectId: "bakery" } });
  expect(await world.call("tasks.read", { task: "ZZ-1" })).toEqual({ status: "missing" });
});

describe("tasks.send", () => {
  it("hands the text over and keeps it in the task's history", async () => {
    const { call, fake, tabId } = await working();
    expect(await call("tasks.send", { task: "QUIZ-1", text: " Use 20 seconds. ", caller: CALLER })).toEqual({ status: "delivered", key: "QUIZ-1" });
    expect(fake.sentAgentTexts).toMatchObject([{ tabId, text: expect.stringMatching(/\n\nUse 20 seconds\.$/) }]);
    expect(await call("tasks.read", { task: "QUIZ-1" })).toMatchObject({
      history: [{ kind: "started" }, { at: NOW, kind: "message", text: "Use 20 seconds.", from: CALLER.tabId }],
      delivery: { status: "delivered" },
    });
  });

  it("says why a text waits", async () => {
    const { call, fake, tabId } = await working();
    fake.updateAgentTab(tabId, { state: "needs-you" });
    expect(await call("tasks.send", { task: "QUIZ-1", text: "Hello" })).toMatchObject({ status: "waiting", key: "QUIZ-1", reason: expect.stringMatching(/\.$/) });
  });

  it("refuses a blank text, one that is too long, and a task with no crewmate at work", async () => {
    const world = await working();
    expect(await world.call("tasks.send", { task: "QUIZ-1", text: "x".repeat(20_000) })).toMatchObject({ status: "refused" });
    putTask(world, taskRecord({ id: "00000009", key: "QUIZ-9", seq: 9, status: "done" }));
    expect(await world.call("tasks.send", { task: "QUIZ-9", text: "Hello" })).toEqual({ status: "refused", refusal: "Nothing was sent. Task QUIZ-9 is done and has no crewmate at work." });
    expect(await world.call("tasks.send", { task: "ZZ-1", text: "Hello" })).toEqual({ status: "missing" });
    expect(await world.call("tasks.send", { task: "QUIZ-1", text: " " })).toEqual({ status: "refused", refusal: "Nothing was sent. The message is blank." });
    expect(world.fake.sentAgentTexts).toEqual([]);
  });
});
