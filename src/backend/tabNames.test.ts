import type { ApiHandler } from "pomade-kit/sdk";
import { HostError } from "pomade-kit/sdk";
import { expect, it } from "vitest";

import { taskRecord } from "../tasks/record.fixture.ts";
import { GROUP, mateWorld, quiet } from "./mates/mates.fixture.ts";
import { tabNames } from "./tabNames.ts";
import { putTask, taskWorld } from "./tasks.fixture.ts";

/** A tab of the crew's, with an Agents app that answers a new name as `rename` does. */
async function world(rename: (name: string) => Promise<void>) {
  const asked: { id: string; name: string }[] = [];
  const handler: ApiHandler = async (params) => {
    const request = params as (typeof asked)[number];
    asked.push(request);
    await rename(request.name);
    return { sessions: [] };
  };
  const { fake, host } = await taskWorld({ apps: { "pomade-agents": { "sessions.rename": handler } } });
  const said: string[] = [];
  const names = tabNames({ host: () => host, titleOf: (tab) => (tab.tabId === "tab-1" ? "QUIZ-1 Add a timer" : undefined), say: (words) => said.push(words) });
  await host.events.subscribe("agentTab.changed", ({ tab }) => names.seen(tab));
  const tab = () => fake.agentTabs.find(({ tabId }) => tabId === "tab-1");
  return { fake, host, asked, said, tab };
}

it("names the session once its tab is marked unnamed, each session once, and never one that has a title", async () => {
  const { fake, host, asked, tab } = await world((name) => host.agentTabs.setTitle("tab-1", name));
  fake.updateAgentTab("tab-1", { state: "working" });
  await quiet();
  expect(asked).toEqual([]);

  await host.agentTabs.setTitle("tab-1", null);
  await expect.poll(() => tab()?.title).toBe("QUIZ-1 Add a timer");
  // The Owner takes the name away.
  await host.agentTabs.setTitle("tab-1", null);
  await quiet();
  expect(asked).toEqual([{ id: "s-1", name: "QUIZ-1 Add a timer" }]);
  // `/clear`: another session, unnamed again.
  fake.updateAgentTab("tab-1", { sessionId: "s-2" }, "clear");
  await expect.poll(() => tab()?.unnamed).toBe(false);
  expect(asked.at(-1)).toEqual({ id: "s-2", name: "QUIZ-1 Add a timer" });
});

it("leaves the session after /clear without Crew's name when the Owner had named the tab", async () => {
  const { fake, host, asked, tab } = await world((name) => host.agentTabs.setTitle("tab-1", name));
  await host.agentTabs.setTitle("tab-1", null);
  await expect.poll(() => tab()?.title).toBe("QUIZ-1 Add a timer");
  await host.agentTabs.setTitle("tab-1", "Nora's timer");
  await quiet();
  fake.updateAgentTab("tab-1", { sessionId: "s-2" }, "clear");
  await host.agentTabs.setTitle("tab-1", null);
  await quiet();
  expect(asked).toHaveLength(1);
  expect(tab()?.unnamed).toBe(true);
});

it("knows a title of its own that the task or the group has changed since", async () => {
  let title = "Group Leader · Study";
  const { host } = await taskWorld({});
  const set: string[] = [];
  const names = tabNames({ host: () => ({ ...host, agentTabs: { setTitle: (_tab, to) => Promise.resolve(void set.push(String(to))) } }), titleOf: () => title, say: () => {} });
  const [tab] = await host.agentTabs.list();
  if (!tab) throw new Error("no tab");
  names.seen({ ...tab, title, titleSource: "app", unnamed: false });
  await quiet();
  title = "Group Leader · School";
  names.seen({ ...tab, sessionId: "s-2", titleSource: "default", unnamed: true });
  await expect.poll(() => set).toEqual(["Group Leader · School"]);
});

it("knows as its own the title that a tab may have kept, which calls the Group Leader the first mate", async () => {
  const { host } = await taskWorld({});
  const [tab] = await host.agentTabs.list();
  if (!tab) throw new Error("no tab");
  const after = async (title: string): Promise<string[]> => {
    const set: string[] = [];
    const names = tabNames({ host: () => ({ ...host, agentTabs: { setTitle: (_tab, to) => Promise.resolve(void set.push(String(to))) } }), titleOf: () => "Group Leader · Study", say: () => {} });
    names.seen({ ...tab, title, titleSource: "app", unnamed: false });
    await quiet();
    names.seen({ ...tab, sessionId: "s-2", titleSource: "default", unnamed: true });
    await quiet();
    return set;
  };
  expect(await after("First mate · Study")).toEqual(["Group Leader · Study"]);
  expect(await after("My first mate")).toEqual([]);
});

it("puts the title on the tab once when the session cannot be named", async () => {
  const { host, asked, said, tab } = await world(() => Promise.reject(new HostError("not-ready", "It has no record.")));
  await host.agentTabs.setTitle("tab-1", null);
  await expect.poll(() => tab()).toMatchObject({ title: "QUIZ-1 Add a timer", unnamed: false });
  await host.agentTabs.setTitle("tab-1", null);
  await quiet();
  expect([tab()?.unnamed, asked.length, said]).toEqual([true, 1, [expect.stringContaining("It has no record.")]]);
});

it("knows the tabs of its crewmates and Group Leaders by their sessions, and leaves every other tab alone", async () => {
  const at = await mateWorld();
  const { fake, host, files, index } = at;
  await at.begin();
  const { names } = at.crew;
  const mate = () => fake.agentTabs.find(({ tabId }) => tabId === at.mateTab());
  await host.agentTabs.setTitle(at.mateTab(), null);
  names.seen(mate() as NonNullable<ReturnType<typeof mate>>);
  await expect.poll(() => mate()?.title).toBe("Group Leader · Study");
  expect(at.crew.mates.agentOf(GROUP)?.sessionId).toBe("m-1");

  const other = () => fake.agentTabs.find(({ tabId }) => tabId === "tab-1");
  await host.agentTabs.setTitle("tab-1", null);
  names.seen(other() as NonNullable<ReturnType<typeof other>>);
  await quiet();
  expect(other()?.unnamed).toBe(true);
  const task = taskRecord({ crewmate: { agentId: "claude", tabId: "tab-1", sessionId: "s-1" } });
  putTask({ files, index }, task);
  names.seen(other() as NonNullable<ReturnType<typeof other>>);
  await expect.poll(() => other()?.title).toBe(`${task.key} ${task.title}`);
});
