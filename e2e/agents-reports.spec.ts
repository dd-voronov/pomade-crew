// What the Agents app is told of the crew, end to end: the built backend and commands as processes, a stand-in for the
// agents, and one for the Agents app that checks each report with the kit's own checks.

import { expect, test as base } from "@playwright/test";

import { type StandInReports, standInReports } from "../src/backend/provider/agents.fixture";
import { AGENTS_READY } from "../src/backend/provider/ready";
import { CREWMATE_SESSION, GROUP_LEADER_SESSION, SECOND_SESSION } from "./support/crew";
import { does, groupLeaderIn, GROUP, taskIn } from "./support/groupLeader";
import { type CrewWindow, withCrewWindow } from "./support/window";

const test = base.extend<{ agents: StandInReports; crew: CrewWindow }>({
  agents: async ({}, use) => use(standInReports()),
  crew: async ({ page, agents }, use) => withCrewWindow(page, use, undefined, { group: GROUP, bakery: true, apps: { "pomade-agents": agents.api } }),
});

const SESSIONS = { quizlab: CREWMATE_SESSION, bakery: SECOND_SESSION };

test("one request that starts two crewmates is three linked sessions for an Agents app that comes later, and a closed task is told", async ({ crew, agents }) => {
  test.slow();
  agents.down = "app-absent";
  const mate = await groupLeaderIn(crew);
  for (const [project, sessionId] of Object.entries(SESSIONS)) {
    await does(crew.crew(["start", "--project", project, "--title", `Show prices in ${project}`, "--goal", "They show."], mate.env));
    crew.fake.updateAgentTab((await taskIn(crew, project)).crewmate.tabId, { sessionId, state: "working" }, "first");
    await expect.poll(async () => (await taskIn(crew, project)).crewmate).toMatchObject({ sessionId });
  }
  expect(agents.sessions.size).toBe(0);

  // Crew has said all it had to say, and tries nothing by itself: the app's event alone brings the reports.
  let asked = 0;
  const isQuiet = (): boolean => asked === (asked = agents.asked);
  await expect.poll(isQuiet, { intervals: [1000] }).toBe(true);
  agents.down = undefined;
  expect(agents.sessions.size).toBe(0);
  crew.fake.emitEvent(AGENTS_READY, {});
  await expect.poll(() => agents.sessions.size).toBe(3);
  expect(agents.agents.at(-1)).toMatchObject({ id: "crew", name: "Crew" });
  expect(agents.sessions.get(GROUP_LEADER_SESSION)).toEqual({
    id: GROUP_LEADER_SESSION,
    member: `first-mate:${GROUP.id}`,
    role: { id: "first-mate", label: "Group Leader", labelMany: "Group Leaders" },
    place: { group: GROUP.id },
    page: { screen: { screen: "first-mate", key: GROUP.id } },
  });
  const crewmateOf = async (project: keyof typeof SESSIONS, closed: boolean) => {
    const { id, key } = await taskIn(crew, project);
    return {
      id: SESSIONS[project],
      member: `crewmate:${id}`,
      role: { id: "crewmate", label: "Crewmate", labelMany: "Crewmates" },
      task: { id, label: key, title: `Show prices in ${project}`, closed },
      place: { project },
      startedBy: GROUP_LEADER_SESSION,
    };
  };
  for (const project of ["quizlab", "bakery"] as const) expect(agents.sessions.get(SESSIONS[project])).toEqual(await crewmateOf(project, false));

  // The Group Leader's conversation is cleared: what it started stays started by the one before.
  crew.fake.updateAgentTab(mate.tabId, { sessionId: "m-2" }, "clear");
  await expect.poll(() => agents.sessions.get("m-2")?.member).toBe(`first-mate:${GROUP.id}`);

  const { key, crewmate } = await taskIn(crew, "bakery");
  crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  await does(crew.crew(["settle", "--task-id", key, "--mode", "discard", "--closing-sentence", "Nobody needs it."], mate.env));
  await expect.poll(() => agents.sessions.get(SESSIONS.bakery)?.task?.closed).toBe(true);
  expect(agents.sessions.get(SESSIONS.bakery)).toEqual(await crewmateOf("bakery", true));
  expect(agents.sessions.get(SESSIONS.quizlab)).toEqual(await crewmateOf("quizlab", false));

  // Another run of Pomade over the same backend, then another backend: each is told the agent and everything anew.
  const told = new Map(agents.sessions);
  let reported = agents.agents.length;
  agents.sessions.clear();
  await crew.restartWindow("run-2");
  await expect.poll(() => agents.agents.length).toBeGreaterThan(reported);
  await expect.poll(() => new Map([...agents.sessions].sort())).toEqual(new Map([...told].sort()));
  agents.sessions.clear();
  reported = agents.agents.length;
  await crew.stopBackend();
  await crew.startBackend();
  await expect.poll(() => agents.agents.length).toBeGreaterThan(reported);
  await expect.poll(() => new Map([...agents.sessions].sort())).toEqual(new Map([...told].sort()));
  expect(agents.refused).toEqual([]);
});
