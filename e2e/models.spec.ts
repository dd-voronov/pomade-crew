// What a crewmate runs on, end to end: the built command and backend over a scripted Agents app, and the model
// and effort Pomade is asked to start its agent with.

import { access, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { type StandInAgentsApp, standInAgentsApp } from "./support/agentsApp";
import { AS_CREW, createCrewWorld, type CrewWorld } from "./support/crew";
import { mateIn } from "./support/mate";

type Options = NonNullable<Parameters<typeof createCrewWorld>[0]>;

const test = base.extend<{ agents: StandInAgentsApp; saved: NonNullable<Options["saved"]>; crew: CrewWorld }>({
  agents: async ({}, use) => use(standInAgentsApp()),
  saved: [{}, { option: true }],
  crew: async ({ agents, saved }, use) => withCrew({ apps: agents.apps, saved }, use),
});

async function withCrew(options: Options, use: (crew: CrewWorld) => Promise<void>): Promise<void> {
  const crew = await createCrewWorld(options);
  try {
    await crew.startBackend();
    await use(crew);
  } finally {
    await crew.dispose();
  }
}

const start = (crew: CrewWorld, ...flags: string[]) => crew.crew(["start", "--title", "Add a timer", "--goal", "A question closes after 30 seconds.", ...flags]);
const branchesOf = (crew: CrewWorld): Promise<string> => crew.git("for-each-ref", "--format=%(refname:short)", "refs/heads");

async function expectNothingStarted(crew: CrewWorld): Promise<void> {
  expect(crew.fake.openedAgentTabs).toEqual([]);
  expect(await branchesOf(crew)).toBe("main");
  expect(await readdir(join(crew.state, "starts"))).toEqual([]);
  await expect(access(join(crew.tasks, "project-quizlab"))).rejects.toThrow();
}

test("a start of each level launches with its model and effort; one that names no level is Normal", async ({ crew }) => {
  for (const [flags, model, effort, words] of [
    [["--intelligence", "low"], "sonnet", "medium", "Sonnet with the effort Medium, for a task of the level Simple."],
    [["--intelligence", "medium"], "opus", "medium", "Opus with the effort Medium, for a task of the level Normal."],
    [["--intelligence", "high"], "fable", "medium", "Fable with the effort Medium, for a task of the level Hard."],
    [["--intelligence", "premium", "--premium-ask"], "fable", "xhigh", "Fable with the effort Extra high, for a task of the level On demand."],
    [["--premium-ask"], "fable", "xhigh", "for a task of the level On demand."],
    [[], "opus", "medium", "Opus with the effort Medium, for a task of the level Normal."],
  ] as const) {
    expect(await start(crew, ...flags)).toMatchObject({ exitCode: 0, stderr: "", stdout: expect.stringContaining(words) });
    expect(crew.fake.openedAgentTabs.at(-1)).toMatchObject({ agentId: "claude", mode: "full-autonomy", model, effort });
  }
  const list = await crew.crew(["list"]);
  const key = /([A-Z]+-4),/.exec(list.stdout)?.[1] ?? "";
  const shown = await crew.crew(["show", key]);
  for (const line of ["level: On demand", "agent: claude", "model: Fable", "effort: Extra high"]) expect(shown.stdout).toContain(line);
});

test("the help of start says what the level is when none is given", async ({ crew }) => {
  expect((await crew.crew(["start", "--help"])).stdout).toContain("medium unless given: Low, medium or high; premium needs the captain's premium ask.");
});

test("premium without the captain's ask starts nothing and says what to do", async ({ crew }) => {
  expect(await start(crew, "--intelligence", "premium")).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("make the call again with `--premium-ask`") });
  await expectNothingStarted(crew);
});

test("with Fable used up a Hard task runs on Opus, and the caller is told", async ({ crew, agents }) => {
  agents.usedUp.set("fable", null);
  const started = await start(crew, "--intelligence", "high");
  expect(started).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("Fable is used up, so it runs on the model of the level Normal.") });
  expect(crew.fake.openedAgentTabs).toMatchObject([{ model: "opus", effort: "medium" }]);
});

test("with every model used up nothing starts, and the first reset is said", async ({ crew, agents }) => {
  const reset = new Date();
  reset.setDate(reset.getDate() + 1);
  reset.setHours(9, 30, 0, 0);
  agents.usedUp.set("opus", new Date(reset.getTime() + 3_600_000).toISOString()).set("sonnet", reset.toISOString()).set("fable", null);
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(reset);
  expect(await start(crew)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining(`The first is back ${day} at 09:30.`) });
  await expectNothingStarted(crew);
});

test("a Codex agent named by the caller starts on its own model", async ({ crew }) => {
  expect(await start(crew, "--agent", "codex")).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("the agent `codex` on its own model and effort") });
  const [opened] = crew.fake.openedAgentTabs;
  expect(opened).toMatchObject({ agentId: "codex" });
  expect(opened).not.toHaveProperty("model");
});

test("without the Agents app a crewmate starts, and the caller is told that the limits were not checked", async () => {
  await withCrew({}, async (crew) => {
    expect(await start(crew, "--intelligence", "high")).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("the limits were not checked.") });
    expect(crew.fake.openedAgentTabs).toMatchObject([{ agentId: "claude", model: "fable", effort: "medium" }]);
  });
});

test.describe("with a table and agents of the user's own", () => {
  test.use({ saved: { modelsByLevel: { low: [{ model: "haiku", effort: "high" }] }, crewmateAgents: ["claude"] } });

  test("a start runs on the saved model", async ({ crew }) => {
    expect((await start(crew, "--intelligence", "low")).exitCode).toBe(0);
    expect(crew.fake.openedAgentTabs).toMatchObject([{ model: "haiku", effort: "high" }]);
  });
});

test.describe("with no agent ticked", () => {
  test.use({ saved: { crewmateAgents: [] } });

  test("nothing starts, and the settings are named", async ({ crew }) => {
    expect(await start(crew)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("The captain chooses the agents for crewmates in Crew's settings.") });
    await expectNothingStarted(crew);
  });
});

test("a crewmate that comes back after a merge that failed runs on its model and effort", async ({ crew }) => {
  const at = await mateIn(crew, { flags: ["--premium-ask"] });
  await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
  await writeFile(join(crew.repo, "form.txt"), "another form\n");
  await crew.git("add", ".");
  await crew.git("commit", "-qm", "feat: another form");
  const cardId = await at.show();
  at.rest();
  expect(await crew.fake.callApi("cards.answer", { projectId: "quizlab", cardId, revision: 1, button: "merge", answers: [] }, AS_CREW)).toMatchObject({ status: "answered" });
  await expect.poll(() => crew.fake.openedAgentTabs.length).toBe(2);
  expect(crew.fake.openedAgentTabs[1]).toMatchObject({ sessionId: "c-1", mode: "full-autonomy", model: "fable", effort: "xhigh" });
});

test("the Agents app has a crewmate's name for its session, also after /clear, and the tab keeps its title", async ({ crew, agents }) => {
  const named: { id: string; name: string }[] = [];
  let tabId = "";
  /** As the Agents app titles a tab. */
  const retitle = (title: string, unnamed: boolean): void => {
    const change = { state: "idle" as const, title, unnamed };
    crew.fake.updateAgentTab(tabId, change);
  };
  agents.apps["pomade-agents"]["sessions.rename"] = async (params) => {
    const asked = params as (typeof named)[number];
    named.push(asked);
    retitle(asked.name, false);
    return {};
  };
  await start(crew);
  const tab = () => crew.fake.agentTabs.find((one) => one.tabId === tabId);
  tabId = crew.fake.agentTabs.find(({ title }) => title.endsWith("Add a timer"))?.tabId ?? "";
  const title = tab()?.title ?? "";
  expect(title).toMatch(/^[A-Z]+-1 Add a timer$/);
  for (const [sessionId, cause] of [
    ["c-1", undefined],
    ["c-2", "clear"],
  ] as const) {
    crew.fake.updateAgentTab(tabId, { sessionId }, cause);
    // A session without a name: the title goes.
    retitle("Claude Code", true);
    await expect.poll(() => tab()).toMatchObject({ title, unnamed: false });
  }
  expect(named).toEqual([
    { id: "c-1", name: title },
    { id: "c-2", name: title },
  ]);
});
