// The Group Leader's commands on tasks end to end: the built commands and backend as processes, the fake host between
// them, a real git repository, the task files on disk.

import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { AGENT, createCrewWorld, type CrewWorld } from "./support/crew";
import { button, mateIn, openCard } from "./support/mate";
import { LANDS } from "./support/pace";
import { withCrewWindow } from "./support/window";

const test = base.extend<{ crew: CrewWorld }>({
  crew: async ({}, use) => {
    const crew = await createCrewWorld();
    try {
      await crew.startBackend();
      await use(crew);
    } finally {
      await crew.dispose();
    }
  },
});

type Task = { id: string; key: string; status: string; title: string; branch?: string; worktreeDir?: string; crewmate?: { tabId: string } };

const owner = (crew: CrewWorld): string => join(crew.tasks, `project-${AGENT.projectId}`);
const folderOf = async (crew: CrewWorld, key: string): Promise<string> => join(owner(crew), (await readdir(owner(crew))).find((name) => name.startsWith(`${key}-`)) ?? key);
const taskIn = async (crew: CrewWorld, key: string): Promise<Task> => JSON.parse(await readFile(join(await folderOf(crew, key), "task.json"), "utf8")) as Task;
const statusOf = async (crew: CrewWorld, key: string): Promise<string> => (await taskIn(crew, key)).status;
const textsTo = (crew: CrewWorld, tabId: string | undefined): string => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text).join("\n");
const branches = async (crew: CrewWorld): Promise<string[]> => (await crew.git("for-each-ref", "--format=%(refname:short)", "refs/heads")).split("\n");

/** Runs a verb of `pomade-crew` that has to work; its words. */
async function does(crew: CrewWorld, ...args: string[]): Promise<string> {
  const ran = await crew.crew(args);
  expect(ran, ran.stdout).toMatchObject({ exitCode: 0, stderr: "" });
  return ran.stdout;
}

/** Files a task; its key. */
async function file(crew: CrewWorld, title: string, ...more: string[]): Promise<string> {
  const key = /Planned ([A-Z0-9]+-\d+) /.exec(await does(crew, "create", "--title", title, "--goal", `${title}, as asked.`, ...more))?.[1];
  if (key === undefined) throw new Error(`no key for ${title}`);
  return key;
}

test("an agent files a task, has two others wait on it, starts one of them, and closes the first without starting it: both go on", async ({ crew }) => {
  const scores = await file(crew, "Store the scores");
  const timer = await file(crew, "Add a quiz timer", "--intelligence", "low");
  const sound = await file(crew, "Play a sound");
  expect(crew.fake.openedAgentTabs).toEqual([]);
  expect(await branches(crew)).toEqual(["main"]);

  // One at work, and one that has not started.
  expect(await does(crew, "update", "--task", timer, "--start-now")).toContain(timer);
  const { crewmate } = await taskIn(crew, timer);
  crew.fake.updateAgentTab(crewmate?.tabId ?? "", { sessionId: "timer-1", state: "idle" }, "first");
  expect(await does(crew, "link", "--from", scores, "--to", timer, "--type", "blocks")).toContain(`Recorded: ${scores} blocks ${timer}`);
  await does(crew, "link", "--from", scores, "--to", sound, "--type", "blocks");
  expect(await crew.crew(["update", "--task", sound, "--start-now"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining(`it waits on ${scores}`) });
  await does(crew, "update", "--task", sound, "--start-policy", "when-ready", "--blocked-by", scores);
  expect(await statusOf(crew, sound)).toBe("open");

  expect(await does(crew, "settle", "--task-id", scores, "--mode", "done", "--why", "released", "--evidence", "Version 2 stores them.", "--closing-sentence", "Version 2 stores the scores already.")).toContain(`Closed ${scores}`);
  expect(await statusOf(crew, scores)).toBe("done");
  await expect.poll(() => statusOf(crew, sound)).toBe("active");
  await expect.poll(() => textsTo(crew, crewmate?.tabId)).toContain(scores);
  expect(crew.fake.openedAgentTabs).toHaveLength(2);
  expect(await branches(crew)).toEqual((await Promise.all([timer, sound].map((key) => taskIn(crew, key)))).map(({ branch }) => branch).concat("main").sort());
  expect(await does(crew, "show", scores)).toContain("Version 2 stores the scores already.");
});

test("a verb Crew has not built gets the one answer, from both commands", async ({ crew }) => {
  for (const [ran, called] of [
    [await crew.crew(["interrupt", "--task-id", "QUIZ-1"]), "pomade-crew interrupt"],
    [await crew.task(["move", "--task", "QUIZ-1"], AGENT.tabId), "pomade-crew-task move"],
  ] as const) {
    expect(ran).toMatchObject({ exitCode: 1, stdout: expect.stringContaining(`Crew has not built ${called}. Nothing was done; do not call it again.`) });
  }
});

test("a merge card held by a follow-up is free once the Group Leader has closed the follow-up", async ({ page }) => {
  test.slow();
  await withCrewWindow(page, async (crew) => {
    const at = await mateIn(crew);
    const { key } = await at.task();
    await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
    await crew.task(["followup", "--title", "Mute the tick", "--goal", "The tick is quiet.", "--why", "It is loud.", "--blocks-me"], at.tabId);
    const next = key.replace(/\d+$/, "2");
    expect(await crew.card(["emit", ...at.card], { POMADE_TAB_ID: at.tabId })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining(next) });
    expect(await does(crew, "update", "--task", next, "--drop", "--reason", "The tick is quiet already.")).toContain(`Dropped ${next}`);
    at.rest();
    await expect.poll(() => textsTo(crew, at.tabId)).toContain(next);
    await at.show();
    await button(await openCard(crew), "Merge the branch").click();
    await expect.poll(() => statusOf(crew, key), LANDS).toBe("done");
    expect(await crew.git("show", "main:form.txt")).toBe("words beside the field");
  });
});

test("an open follow-up starts like any task, with why it is needed in its brief", async ({ crew }) => {
  const at = await mateIn(crew);
  const next = (await at.task()).key.replace(/\d+$/, "2");
  await crew.task(["followup", "--title", "Mute the tick", "--goal", "The tick is quiet.", "--why", "It is loud on the main line."], at.tabId);
  await does(crew, "update", "--task", next, "--start-now");
  const { status, branch, worktreeDir = "" } = await taskIn(crew, next);
  expect(status).toBe("active");
  expect(await crew.git("-C", join(crew.workspace, worktreeDir), "branch", "--show-current")).toBe(branch);
  const brief = await readFile(join(await folderOf(crew, next), "brief.md"), "utf8");
  expect(brief).toContain("It is loud on the main line.");
  expect(brief).toContain(worktreeDir);
});

test("a backend killed while it starts a filed task leaves the task filed, and it starts later", async ({ crew }) => {
  const key = await file(crew, "Add a quiz timer");
  const before = await taskIn(crew, key);
  const brief = await readFile(join(await folderOf(crew, key), "brief.md"), "utf8");
  await Promise.all([crew.killBackendAt("worktree"), crew.crew(["update", "--task", key, "--start-now"])]);
  expect(await branches(crew)).toHaveLength(2);
  await crew.startBackend();
  await expect.poll(() => readdir(join(crew.state, "starts"))).toEqual([]);
  expect(await taskIn(crew, key)).toEqual(before);
  expect(await readFile(join(await folderOf(crew, key), "brief.md"), "utf8")).toBe(brief);
  expect(await branches(crew)).toEqual(["main"]);
  await does(crew, "update", "--task", key, "--start-now");
  expect(await statusOf(crew, key)).toBe("active");
});

test("discard ends the crewmate and drops its branch, once the captain gave the work up", async ({ crew }) => {
  const at = await mateIn(crew);
  const { key, worktreeDir } = await at.task();
  await at.commit("form.txt", "words\n", "Say what is wrong");
  at.rest();
  const settle = ["settle", "--task-id", key, "--mode", "discard", "--closing-sentence", "The captain gave the form up."];
  expect(await crew.crew(settle)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Discard with confirm to abandon it.") });
  expect(await does(crew, ...settle, "--confirm")).toContain("Discarded.");
  expect(await statusOf(crew, key)).toBe("dropped");
  expect(await branches(crew)).toEqual(["main"]);
  await expect(access(join(crew.workspace, worktreeDir))).rejects.toThrow();
  expect(crew.fake.closedAgentTabs).toEqual([at.tabId]);
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
});
