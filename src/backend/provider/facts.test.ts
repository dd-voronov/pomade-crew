// What the Agents app is told of the crew's sessions, over the backend's parts with the kit's fake Pomade.

import { checkReportAgentParams, type ProviderSession } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { NOW, taskRecord } from "../../tasks/record.fixture.ts";
import { taskFolderOf, type TaskRecord } from "../../tasks/record.ts";
import { taskChanges } from "../taskChanges.ts";
import { GROUP, mateWorld } from "../mates/mates.fixture.ts";
import { CALLER, crewOf, putTask, type TaskWorld, taskWorld } from "../tasks.fixture.ts";
import { standInReports } from "./agents.fixture.ts";
import { CREW_AGENT, sessionFacts } from "./facts.ts";
import { memberSessions } from "./memberSessions.ts";

const CREWMATE_ROLE = { id: "crewmate", label: "Crewmate", labelMany: "Crewmates" };
const MATE_ROLE = { id: "first-mate", label: "Group Leader", labelMany: "Group Leaders" };
const STARTER = { tabId: "tab-1", sessionId: "s-1" };

it("has an agent the Agents app takes, with Crew's own icon", () => {
  expect(checkReportAgentParams(CREW_AGENT)).toEqual({ ok: true, value: CREW_AGENT });
  expect(CREW_AGENT).toMatchObject({ id: "crew", name: "Crew", icon: expect.stringMatching(/^<svg/) });
});

/** The backend as `main.ts` puts it together, as far as reports go; `again` is another start of it. */
async function crewWorld() {
  const agents = standInReports();
  const made = await taskWorld({ apps: { "pomade-agents": agents.api } });
  let crew: ReturnType<typeof crewOf>;
  const changes = taskChanges(() => crew.reports.look());
  const world: TaskWorld = { ...made, files: changes.noting(made.files) };
  const again = () => {
    crew = crewOf(world, () => NOW, { reportsPace: { settleMs: 5, retryMs: [] } });
    crew.reports.all();
    return crew;
  };
  const { tabId } = await made.host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", prompt: "Go.", background: true });
  const task = taskRecord({ crewmate: { agentId: "claude", tabId }, startedBy: STARTER });
  putTask(world, task);
  again();
  await made.host.events.subscribe("agentTab.changed", (change) => crew.crewmates.tabChanged(change));
  const edit = (fields: Partial<TaskRecord>) => {
    const read = made.files.read(taskFolderOf(task));
    if (read.status !== "ok") throw new Error(read.status);
    world.files.put({ ...read.task, ...fields });
    made.index.followAll();
  };
  return { ...world, agents, task, tabId, edit, again, crew: () => crew };
}
const crewmate = (id: string, fields: Partial<ProviderSession> = {}): ProviderSession => ({
  id,
  member: "crewmate:0a1b2c3d",
  role: CREWMATE_ROLE,
  task: { id: "0a1b2c3d", label: "QUIZ-1", title: "Add a timer", closed: false },
  place: { project: "quizlab" },
  startedBy: "s-1",
  ...fields,
});

describe("a crewmate", () => {
  it("is reported once its session is known, and again as its task closes, opens and changes its title", async () => {
    const at = await crewWorld();
    await expect.poll(() => at.agents.agents).toHaveLength(1);
    expect(at.agents.calls).toEqual([]);
    at.fake.updateAgentTab(at.tabId, { sessionId: "c-1", state: "working" }, "first");
    await expect.poll(() => at.agents.sessions.get("c-1")).toEqual(crewmate("c-1"));

    const { task } = crewmate("c-1");
    if (!task) throw new Error("no task");
    at.edit({ status: "done", closedAt: NOW });
    await expect.poll(() => at.agents.sessions.get("c-1")?.task).toEqual({ ...task, closed: true });
    at.edit({ status: "active" });
    await expect.poll(() => at.agents.sessions.get("c-1")?.task).toEqual(task);
    at.edit({ status: "dropped" });
    await expect.poll(() => at.agents.sessions.get("c-1")?.task?.closed).toBe(true);
    at.edit({ status: "active", title: "Add a clock" });
    await expect.poll(() => at.agents.sessions.get("c-1")?.task).toEqual({ ...task, title: "Add a clock" });
    expect(at.agents.refused).toEqual([]);

    // Its tab's state is none of the facts.
    const { asked } = at.agents;
    at.fake.updateAgentTab(at.tabId, { state: "idle" });
    at.crew().reports.look();
    await new Promise((done) => setTimeout(done, 50));
    expect(at.agents.asked).toBe(asked);
  });

  it("stays the same member with the session that did start it, after /clear of either and a restart of Crew", async () => {
    const at = await crewWorld();
    at.fake.updateAgentTab(at.tabId, { sessionId: "c-1" }, "first");
    at.fake.updateAgentTab("tab-1", { sessionId: "s-2" }, "clear");
    at.fake.updateAgentTab(at.tabId, { sessionId: "c-2" }, "clear");
    at.fake.updateAgentTab("tab-1", { sessionId: "s-3" }, "clear");
    await expect.poll(() => at.agents.sessions.get("c-2")).toEqual(crewmate("c-2"));
    expect(at.files.read(taskFolderOf(at.task))).toMatchObject({ task: { startedBy: { sessionId: "s-3" }, crewmate: { sessionId: "c-2" } } });

    at.agents.sessions.clear();
    at.again();
    await expect.poll(() => [...at.agents.sessions.values()]).toEqual([crewmate("c-2"), crewmate("c-1")]);
  });

  it("names no starter for one a person started, whatever runs in that terminal later", async () => {
    const at = await crewWorld();
    at.edit({ startedBy: { tabId: "tab-1" } });
    at.crew().crewmates.followAll(await at.host.agentTabs.list());
    at.fake.updateAgentTab(at.tabId, { sessionId: "c-1" }, "first");
    const { startedBy: _none, ...rest } = crewmate("c-1");
    await expect.poll(() => at.agents.sessions.get("c-1")).toEqual(rest);
  });

  it("names the agent that had a filed task started, the one before it no more", async () => {
    const at = await crewWorld();
    await at.crew().groupLeaderCalls.create(CALLER, { title: "Store the scores", goal: "They stay.", start_policy: "on-request" });
    const call = (params: object) => at.crew().groupLeaderCalls.update(CALLER, { task: "QUIZ-2", ...params });
    expect(await call({ start_policy: "when-ready", blocked_by: ["QUIZ-1"] })).toMatchObject({ status: "answered" });
    // The task waits; its asker goes on in another session, which then starts it itself.
    at.fake.updateAgentTab("tab-1", { sessionId: "s-2" }, "clear");
    at.edit({ status: "done" });
    expect(await call({ start_now: true })).toMatchObject({ status: "answered" });
    const [row] = at.index.named("QUIZ-2");
    at.fake.updateAgentTab((row?.status === "ok" && row.tabId) || "", { sessionId: "c-9" }, "first");
    await expect.poll(() => at.agents.sessions.get("c-9")?.startedBy).toBe("s-2");
  });

  it("names the session that asked for a task that started by itself later", async () => {
    const at = await crewWorld();
    await at.crew().groupLeaderCalls.create(CALLER, { title: "Store the scores", goal: "They stay.", start_policy: "when-ready", blocked_by: ["QUIZ-1"] });
    at.fake.updateAgentTab("tab-1", { sessionId: "s-2" }, "clear");
    at.edit({ status: "done" });
    at.crew().queued.sweep();
    await at.crew().queued.settled();
    const [row] = at.index.named("QUIZ-2");
    at.fake.updateAgentTab((row?.status === "ok" && row.tabId) || "", { sessionId: "c-9" }, "first");
    await expect.poll(() => at.agents.sessions.get("c-9")?.startedBy).toBe("s-1");
  });

  it.each([
    ["on several lines", "Add\n  a timer", "Add a timer"],
    ["too long, cut between letters", `${"a".repeat(199)}🙂`, "a".repeat(199)],
    ["blank", " \n ", undefined],
  ])("has a title the Agents app takes from one %s", async (_what, title, shown) => {
    const { index, files, state } = await taskWorld();
    putTask({ files, index }, taskRecord({ title }));
    const facts = sessionFacts({ index, sessions: memberSessions({ state, say: () => {} }), mates: { groups: () => [], sessionsOf: () => [], writtenDown: () => [] } });
    expect(facts(true).map(({ task }) => task?.title)).toEqual([shown]);
  });
});

describe("a Group Leader", () => {
  const mate = (id: string): ProviderSession => ({ id, member: `first-mate:${GROUP}`, role: MATE_ROLE, place: { group: GROUP }, page: { screen: { screen: "first-mate", key: GROUP } } });
  const factsOf = (at: Awaited<ReturnType<typeof mateWorld>>) => sessionFacts({ index: at.index, sessions: memberSessions({ state: at.state, say: () => {} }), mates: at.crew.mates });

  it("stays the same member after /clear, a fork and Start fresh, with every session it had", async () => {
    const at = await mateWorld({ sessions: { "m-2": { provider: "claude-code", transcript: "/nowhere" } } });
    await at.begin();
    expect(factsOf(at)(false)).toEqual([mate("m-1")]);
    at.fake.updateAgentTab(at.mateTab(), { sessionId: "m-2" }, "fork");
    await expect.poll(() => factsOf(at)(false)).toEqual([mate("m-2"), mate("m-1")]);
    // This conversation cannot be written down, so it stays among those to be.
    at.fake.updateAgentTab(at.mateTab(), { sessionId: "m-3" }, "clear");
    await expect.poll(() => factsOf(at)(false)).toEqual([mate("m-3"), mate("m-2"), mate("m-1")]);
    // The transcript of this one is gone: no file names it.
    at.fake.updateAgentTab(at.mateTab(), { sessionId: "m-4" }, "clear");
    await expect.poll(() => at.crew.mates.sessionsOf(GROUP)).toEqual(["m-4", "m-2"]);
    expect(factsOf(at)(false).map(({ id }) => id).sort()).toEqual(["m-1", "m-2", "m-3", "m-4"]);
  });

  it("has the sessions of its written-down conversations among the past ones", async () => {
    const at = await mateWorld();
    await at.begin();
    const facts = sessionFacts({ index: at.index, sessions: { of: () => ({}) }, mates: { ...at.crew.mates, writtenDown: () => ["m-0", "m-1"] } });
    expect(facts(true)).toEqual([mate("m-1"), mate("m-0")]);
    expect(facts(false)).toEqual([mate("m-1")]);
  });
});
