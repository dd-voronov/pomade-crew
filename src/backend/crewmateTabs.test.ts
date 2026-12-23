import type { AgentTabInfo, AgentTabSessionCause } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { crewmateTabs } from "./crewmateTabs.ts";
import { crewmateOf, memberSessions } from "./provider/memberSessions.ts";
import { putTask, taskWorld } from "./tasks.fixture.ts";

const fresh = { agentId: "claude", tabId: "tab-2" };
const known = { ...fresh, sessionId: "c-1" };

it.each<[string, NonNullable<TaskRecord["crewmate"]>, { tabId: string; sessionId: string | null }, AgentTabSessionCause | undefined, NonNullable<TaskRecord["crewmate"]>]>([
  ["its first session", fresh, { tabId: "tab-2", sessionId: "c-1" }, "first", known],
  ["a session there already when Crew looks", fresh, { tabId: "tab-2", sessionId: "c-1" }, undefined, known],
  ["a cleared session", known, { tabId: "tab-2", sessionId: "c-2" }, "clear", { ...fresh, sessionId: "c-2" }],
  ["its session in another tab", known, { tabId: "tab-3", sessionId: "c-1" }, "resume", { ...known, tabId: "tab-3" }],
  ["another conversation in its tab", known, { tabId: "tab-2", sessionId: "s-9" }, "resume", known],
  ["no session", known, { tabId: "tab-2", sessionId: null }, "unknown", known],
  ["another agent", known, { tabId: "tab-9", sessionId: "s-9" }, "first", known],
])("follows a crewmate through %s", async (_what, before, tab, cause, after) => {
  const { files, index, host, state } = await taskWorld();
  const task = taskRecord({ crewmate: before });
  putTask({ files, index }, task);
  const [seen] = await host.agentTabs.list();
  const tabs = crewmateTabs({ files, index, sessions: memberSessions({ state, say: () => {} }), now: () => NOW + 1 });
  tabs.tabChanged({ tab: { ...(seen as AgentTabInfo), ...tab }, ...(cause ? { session: { cause, previousSessionId: null } } : {}) });
  expect(files.read(taskFolderOf(task))).toMatchObject({ status: "ok", task: { crewmate: after } });
  expect(tabs.agentOf(taskFolderOf(task))).toEqual({ tabId: after.tabId, sessionId: after.sessionId ?? null });
});

it("follows the agent that started a task the same way", async () => {
  const { files, index, host, state } = await taskWorld();
  const task = taskRecord({ crewmate: known, startedBy: { tabId: "tab-1", sessionId: "s-1" } });
  putTask({ files, index }, task);
  const [seen] = await host.agentTabs.list();
  const sessions = memberSessions({ state, say: () => {} });
  const tabs = crewmateTabs({ files, index, sessions });
  tabs.tabChanged({ tab: { ...(seen as AgentTabInfo), tabId: "tab-1", sessionId: "s-2" }, session: { cause: "clear", previousSessionId: "s-1" } });
  expect(tabs.starterOf(taskFolderOf(task))).toEqual({ tabId: "tab-1", sessionId: "s-2" });
  expect(tabs.agentOf(taskFolderOf(task))).toEqual({ tabId: "tab-2", sessionId: "c-1" });
  // The session that did start it is kept.
  expect(sessions.of(crewmateOf(task.id))).toEqual({ startedBy: "s-1" });
});
