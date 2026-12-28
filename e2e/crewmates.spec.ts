// Crewmates end to end, as an agent in a Pomade terminal starts them: the built command and backend as
// processes, the fake host between them, a real git repository, the task files on disk.

import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { AGENT, AS_CREW, createCrewWorld, type CrewWorld, CREWMATE_SESSION, SECOND_SESSION } from "./support/crew";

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

const TIMER = ["start", "--title", "Add a timer", "--goal", "A question closes after 30 seconds.", "--user-words", "Give them a clock!"];
const SOUND = ["start", "--title", "Play a sound", "--goal", "A right answer plays a sound.", "--user-words", "Make it cheer.", "--ticket", "T-7"];

type Task = {
  id: string;
  key: string;
  title: string;
  status: string;
  repoDir: string;
  worktreeDir: string;
  branch: string;
  crewmate: { agentId: string; tabId: string; sessionId?: string };
  startedBy: { tabId: string; sessionId?: string };
  ticket?: string;
};

const there = (path: string): Promise<boolean> => access(path).then(
  () => true,
  () => false,
);
const taskFolders = async (crew: CrewWorld): Promise<string[]> => {
  const owner = join(crew.tasks, `project-${AGENT.projectId}`);
  return (await there(owner)) ? (await readdir(owner)).sort() : [];
};
const folderOf = async (crew: CrewWorld, key: string): Promise<string> => {
  const name = (await taskFolders(crew)).find((each) => each.startsWith(`${key}-`));
  if (name === undefined) throw new Error(`no folder of ${key}`);
  return join(crew.tasks, `project-${AGENT.projectId}`, name);
};
const taskIn = async (crew: CrewWorld, key: string): Promise<Task> => JSON.parse(await readFile(join(await folderOf(crew, key), "task.json"), "utf8")) as Task;
const branchesOf = async (crew: CrewWorld): Promise<string[]> => (await crew.git("for-each-ref", "--format=%(refname:short)", "refs/heads")).split("\n");
const worktreesOf = async (crew: CrewWorld): Promise<string[]> => [...(await crew.git("worktree", "list", "--porcelain")).matchAll(/^worktree (.+)$/gm)].map((each) => each[1] ?? "");

function titled(tasks: Task[], title: string): Task {
  const task = tasks.find((each) => each.title === title);
  if (!task) throw new Error(`no task ${title}`);
  return task;
}

/** The project as it was before any start, but for its `.crew/`. */
async function expectNothingLeft(crew: CrewWorld, main = "main"): Promise<void> {
  expect(await taskFolders(crew)).toEqual([]);
  expect(await branchesOf(crew)).toEqual([main]);
  expect(await worktreesOf(crew)).toEqual([crew.repo]);
  expect(await readdir(join(crew.state, "starts"))).toEqual([]);
  expect(await crew.git("status", "--porcelain")).toBe("");
}

test("two starts give two tasks, two worktrees and two background crewmates, each with its own brief", async ({ crew }) => {
  const [timer, sound] = await Promise.all([crew.crew(TIMER), crew.crew(SOUND)]);
  for (const started of [timer, sound]) expect(started).toMatchObject({ exitCode: 0, stderr: "" });
  expect(await taskFolders(crew)).toHaveLength(2);
  const tasks = await Promise.all((await taskFolders(crew)).map((name) => taskIn(crew, name.split("-").slice(0, 2).join("-"))));
  expect(new Set(tasks.map(({ key }) => key)).size).toBe(2);
  expect(await worktreesOf(crew)).toHaveLength(3);

  const opened = crew.fake.openedAgentTabs;
  expect(opened).toHaveLength(2);
  for (const [title, words, ran] of [
    ["Add a timer", "Give them a clock!", timer],
    ["Play a sound", "Make it cheer.", sound],
  ] as const) {
    const task = titled(tasks, title);
    const worktree = join(crew.workspace, task.worktreeDir);
    expect(task).toMatchObject({ status: "active", repoDir: "Projects/quizlab", startedBy: { tabId: AGENT.tabId, sessionId: AGENT.sessionId } });
    expect(task.key).toMatch(/^[A-Z0-9]{2,4}-[12]$/);
    expect(task.branch).toMatch(/^crew\/[a-z-]+-[0-9a-f]{4}$/);
    expect(ran.stdout).toContain(task.key);
    expect(ran.stdout).toContain(worktree);
    expect(await crew.git("-C", worktree, "branch", "--show-current")).toBe(task.branch);

    const folder = await folderOf(crew, task.key);
    expect(opened.find(({ cwd }) => cwd === task.worktreeDir)).toMatchObject({ agentId: "claude", projectId: AGENT.projectId, mode: "full-autonomy", background: true });
    const prompt = opened.find(({ cwd }) => cwd === task.worktreeDir)?.prompt ?? "";
    expect(prompt).toContain(join(folder, "crewmate.md"));
    expect(prompt).toContain(join(folder, "brief.md"));
    const brief = await readFile(join(folder, "brief.md"), "utf8");
    expect(brief.split("\n")[1]).toBe(words);
    expect(brief).toContain(worktree);
    expect(brief).toContain(`The project's main folder is ${crew.repo}.`);
    expect(await readFile(join(folder, "crewmate.md"), "utf8")).toContain("You are a crewmate");
    expect(crew.fake.agentTabs.find(({ tabId }) => tabId === task.crewmate.tabId)?.title).toBe(`${task.key} ${title}`);
  }
  expect(titled(tasks, "Play a sound").ticket).toBe("T-7");
  // Neither the worktrees nor `.crew/` show in the project.
  expect(await crew.git("status", "--porcelain")).toBe("");
  expect(await readFile(join(crew.repo, ".crew/.gitignore"), "utf8")).toBe("*\n");
  expect(JSON.parse(await readFile(join(crew.repo, ".crew/settings.json"), "utf8"))).toEqual({ delivery: "local-only", rigor: "standard" });
});

test("a start whose worktree cannot be made leaves nothing and says why", async ({ crew }) => {
  await crew.git("branch", "-m", "main", "trunk");
  const refused = await crew.crew(TIMER);
  expect(refused).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("pomade-git worktree failed: There is no main branch here") });
  await expectNothingLeft(crew, "trunk");
  expect(crew.fake.openedAgentTabs).toEqual([]);
  expect((await crew.crew(["list"])).stdout).toBe('count: 0\ntasks: "0 tasks"\n');
});

test("an agent whose Full autonomy is off is refused with what to do, and nothing is left", async () => {
  const crew = await createCrewWorld({
    roster: [{ id: "claude", name: "Claude", command: "claude", provider: "claude", modes: [{ id: "normal", name: "Normal", args: [] }] }],
  });
  try {
    await crew.startBackend();
    const refused = await crew.crew(TIMER);
    expect(refused).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Full autonomy is off in its profile. Turn it on there, or name another agent.") });
    await expectNothingLeft(crew);
  } finally {
    await crew.dispose();
  }
});

test("a start the backend's stop cut short is undone when Crew is back", async ({ crew }) => {
  const [killed, started] = await Promise.all([crew.killBackendAt("worktree"), crew.crew(TIMER)]);
  expect(killed).toBeUndefined();
  expect(started.exitCode).toBe(1);
  expect(await branchesOf(crew)).toHaveLength(2);
  expect(await taskFolders(crew)).toEqual([]);
  await crew.startBackend();
  await expect.poll(() => branchesOf(crew)).toEqual(["main"]);
  await expect.poll(() => readdir(join(crew.state, "starts"))).toEqual([]);
  await expectNothingLeft(crew);
});

test("list and show read the task; send reaches the crewmate, at once or when it can", async ({ crew }) => {
  await crew.crew(TIMER);
  const [name = ""] = await taskFolders(crew);
  const key = name.split("-").slice(0, 2).join("-");
  const { crewmate, branch, id } = await taskIn(crew, key);
  const { tabId } = crewmate;
  // Pomade tells the session after the first prompt.
  crew.fake.updateAgentTab(tabId, { sessionId: "c-1", state: "working" }, "first");
  await expect.poll(async () => (await taskIn(crew, key)).crewmate).toEqual({ agentId: "claude", tabId, sessionId: "c-1" });

  expect((await crew.crew(["list"])).stdout).toContain(`count: 1\ntasks[1]{key,title,state,crewmate,branch,created}:\n  ${key},Add a timer,active,working,${branch},`);
  const elsewhere = { POMADE_TAB_ID: "tab-9", POMADE_PROJECT_ID: "bakery" };
  expect((await crew.crew(["list"], elsewhere)).stdout).toBe('count: 0\ntasks: "0 tasks"\n');
  expect((await crew.crew(["list", "--all"], elsewhere)).stdout).toContain(key);
  const shown = await crew.crew(["show", key.toLowerCase()]);
  expect(shown.exitCode).toBe(0);
  for (const line of [`key: ${key}`, id, "crewmate: working", "session: c-1", "user_words: Give them a clock!", `branch: ${branch}`]) expect(shown.stdout).toContain(line);
  expect(await crew.crew(["show", "ZZ-9"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("code: NOT_FOUND") });

  expect(shown.stdout).toMatch(/times:\n {2}turnaround: "\d+s"\n {2}working: "\d+s"\n {2}paused: "0s"\n {2}waiting: "0s"\n {2}stopped: "0s"\n {2}idle: "\d+s"\n {2}reviewing: "0s"\n/);
  const text = (words: string): string => `This is the first mate's message on your task ${key}. Crew sends it to you.\n\n${words}`;
  expect(await crew.crew(["send", key, "Use 20 seconds."])).toMatchObject({ exitCode: 0, stderr: "" });
  expect(crew.fake.sentAgentTexts).toEqual([{ tabId, text: text("Use 20 seconds.") }]);

  crew.fake.updateAgentTab(tabId, { state: "needs-you" });
  const waits = await crew.crew(["send", key, "Or 25."]);
  expect(waits).toMatchObject({ exitCode: 0, stderr: "" });
  expect((await crew.crew(["show", key])).stdout).toContain('last_message: "waiting: ');
  expect(crew.fake.sentAgentTexts).toHaveLength(1);
  // Kept through a stop of the backend, and sent once the crewmate can take it.
  await crew.stopBackend();
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  await crew.startBackend();
  await expect.poll(() => crew.fake.sentAgentTexts.map((sent) => sent.text)).toEqual([text("Use 20 seconds."), text("Or 25.")]);
  await expect.poll(async () => (await crew.crew(["show", key])).stdout).toContain('last_message: "delivered ');
});

test("another app may read the tasks and not act on them", async ({ crew }) => {
  await crew.crew(TIMER);
  expect(await crew.fake.callApi("tasks.list", {}, { from: "bakery-app" })).toMatchObject({ count: 1 });
  const start = { caller: { tabId: AGENT.tabId, projectId: AGENT.projectId }, params: { title: "Add a door", goal: "There is a door.", user_words: "A door." } };
  await expect(crew.fake.callApi("tasks.start", start, { from: "bakery-app" })).rejects.toThrow();
  for (const method of ["tasks.pause", "tasks.continue", "tasks.continueAll"]) await expect(crew.fake.callApi(method, { task: "QUIZ-1" }, { from: "bakery-app" })).rejects.toThrow("Crew alone may call");
  expect(crew.fake.openedAgentTabs).toHaveLength(1);
  expect(await crew.fake.callApi("tasks.start", start, AS_CREW)).toMatchObject({ status: "started" });
});

test("the command's help names its verbs, and a malformed start exits 2 with the flags", async ({ crew }) => {
  const help = await crew.crew(["--help"]);
  expect(help.exitCode).toBe(0);
  for (const verb of ["start", "list", "show", "send", "pause", "continue", "stop"]) expect(help.stdout).toContain(verb);
  expect(await crew.crew(["start", "--title", "Add a timer"])).toMatchObject({ exitCode: 2, stdout: expect.stringContaining("--goal") });
  expect(await crew.crew(["list"], { POMADE_TAB_ID: undefined })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("code: NO_CHANNEL") });
  await expectNothingLeft(crew);
});

/** A crewmate at work on QuizLab's first task, in its own tab. */
async function atWork(crew: CrewWorld, more: string[] = []): Promise<{ key: string; tabId: string }> {
  expect(await crew.crew([...TIMER, ...more])).toMatchObject({ exitCode: 0 });
  const [name = ""] = await taskFolders(crew);
  const key = name.split("-").slice(0, 2).join("-");
  const { tabId } = (await taskIn(crew, key)).crewmate;
  crew.fake.updateAgentTab(tabId, { sessionId: "c-1", state: "working" }, "first");
  await expect.poll(async () => (await taskIn(crew, key)).crewmate.sessionId).toBe("c-1");
  await expect.poll(async () => (await historyOf(crew, key)).at(-1)).toMatchObject({ kind: "state", state: "working" });
  return { key, tabId };
}
const historyOf = async (crew: CrewWorld, key: string): Promise<Record<string, unknown>[]> =>
  (await readFile(join(await folderOf(crew, key), "history.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
const sentTo = (crew: CrewWorld, tabId: string): string[] => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text);

test("a crewmate's report is on its task and is typed into the session that started it, with the follow-up it filed", async ({ crew }) => {
  const { key, tabId } = await atWork(crew);
  expect(await crew.task(["progress", "Wrote the timer.", "--plan-json", '[{"label":"Test it","short":"Tests","state":"current"}]'], tabId)).toMatchObject({
    exitCode: 0,
    stdout: expect.stringContaining("with your plan: 0 of 1 · Test it."),
  });
  const next = key.replace("-1", "-2");
  const filed = await crew.task(["followup", "--title", "Mute the tick", "--goal", "The tick is quiet.", "--why", "It is loud on the main line."], tabId);
  expect(filed).toMatchObject({ exitCode: 0, stderr: "", stdout: expect.stringContaining(`Filed follow-up ${next} `) });
  expect((await crew.crew(["list", "--state", "open"])).stdout).toContain(`${next},Mute the tick,open,"","",`);

  const text = "A question closes after 30 seconds.\n\nVerified: the timer's tests pass.";
  const reported = await crew.task(["report", "--text", text, "--summary", "The timer works."], tabId);
  expect(reported).toMatchObject({ exitCode: 0, stderr: "", stdout: expect.stringContaining("Reported.") });
  expect((await historyOf(crew, key)).at(-1)).toMatchObject({ kind: "report", text, summary: "The timer works.", file: "report-1.md" });
  expect(sentTo(crew, AGENT.tabId)).toEqual([]);

  crew.fake.updateAgentTab(tabId, { state: "idle" });
  await expect.poll(() => sentTo(crew, AGENT.tabId)).toEqual([
    `This is Crew's news of task ${key}. You started its crewmate, so you are its first mate.\n\n[fm-op] The crewmate reported on task ${key} "Add a timer": ${text} Filed this turn: ${next} "Mute the tick" (not blocking). Each waits on request, discovered from this task.`,
  ]);
  expect((await taskIn(crew, key)).status).toBe("active");
  expect(await worktreesOf(crew)).toHaveLength(2);
  expect((await crew.crew(["show", key])).stdout).toContain("The timer works. (whole: report-1.md)");
  expect((await crew.task(["tasks", "--key", key], tabId)).stdout).toContain("outcome_summary: The timer works.");
});

test("a report that says nothing, or two things at once, is refused and changes nothing", async ({ crew }) => {
  const { key, tabId } = await atWork(crew, ["--result-schema", '{"type":"object","required":["seconds"],"properties":{"seconds":{"type":"integer"}}}']);
  const [record, history] = [await taskIn(crew, key), await historyOf(crew, key)];
  const works = "The timer works as asked.";
  for (const [args, refusal] of [
    [["report", "--text", ""], "text is required: what you finished, found, or are blocked on."],
    [["report", "Done."], "Report refused: it has fewer than 2 words. Write it again in plain words."],
    [["report", "\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD \uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD \uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD"], "Report refused: "],
    [["report", works, "--finished", "--waiting-on-captain-reason", "read it"], "Report refused: pass waiting_on_captain or finished, not both."],
    [["report", works, "--waiting-on-captain-reason", " "], "Report refused: waiting_on_captain needs a reason"],
    [["report", works, "--result", '{"seconds":30}', "--stop", '{"why":"","until":"","owner":"captain"}'], "Report refused: stop needs why"],
    [["report", works], "Report refused: result is missing."],
    [["report", works, "--result", '{"seconds":"ten"}'], "Fix that field so result fits your task's result shape, and report again."],
  ] as const) {
    const refused = await crew.task([...args], tabId);
    expect(refused.exitCode, refused.stdout).toBeGreaterThan(0);
    expect(refused.stdout).toContain(refusal);
  }
  const stranger = await crew.task(["report", works], AGENT.tabId);
  expect(stranger).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("This terminal's agent is no task's crewmate") });
  expect(await taskIn(crew, key)).toEqual(record);
  expect(await historyOf(crew, key)).toEqual(history);
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  expect(await crew.task(["program", "--script", "x"], tabId)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Crew has not built pomade-crew-task program.") });
  expect(crew.fake.sentAgentTexts).toEqual([]);
});

test("a check-back that fell due while Crew was closed wakes the crewmate once", async ({ crew }) => {
  const { key, tabId } = await atWork(crew);
  expect(await crew.task(["report", "The build runs.", "--check-back", '{"minutes":0.02,"waiting_for":"the build"}'], tabId)).toMatchObject({ exitCode: 0 });
  await crew.stopBackend();
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  await crew.startBackend();
  const wake = `This is Crew's message on your task ${key}.\n\nThe time this task was waiting for has come (the build). Carry on from where you stopped.`;
  await expect.poll(() => sentTo(crew, tabId)).toEqual([wake]);
  await crew.stopBackend();
  await crew.startBackend();
  expect((await crew.crew(["show", key])).stdout).toContain('last_message: "delivered ');
  expect(crew.fake.sentAgentTexts).toHaveLength(1);
});

/** Two crewmates on their first turns: the keys and tabs of the timer's and the sound's. */
async function twoAtWork(crew: CrewWorld): Promise<{ timer: Task; sound: Task }> {
  for (const start of [TIMER, SOUND]) expect(await crew.crew(start)).toMatchObject({ exitCode: 0 });
  const read = (): Promise<Task[]> => taskFolders(crew).then((names) => Promise.all(names.map((name) => taskIn(crew, name.split("-").slice(0, 2).join("-")))));
  const tasks = await read();
  for (const [title, sessionId] of [["Add a timer", CREWMATE_SESSION], ["Play a sound", SECOND_SESSION]] as const) {
    crew.fake.updateAgentTab(titled(tasks, title).crewmate.tabId, { sessionId, state: "working" }, "first");
  }
  await expect.poll(async () => (await read()).map(({ crewmate }) => crewmate.sessionId).sort()).toEqual([CREWMATE_SESSION, SECOND_SESSION]);
  return { timer: titled(await read(), "Add a timer"), sound: titled(await read(), "Play a sound") };
}

test("after a restart of Pomade a paused crewmate is still paused, and Continue all sends on only the one that was at work", async ({ crew }) => {
  const { timer, sound } = await twoAtWork(crew);
  const stateOf = async ({ key }: Task): Promise<string | undefined> => /^crewmate: (.*)$/m.exec((await crew.crew(["show", key])).stdout)?.[1];

  const pausing = await crew.crew(["pause", timer.key]);
  expect(pausing).toMatchObject({ exitCode: 0, stderr: "", stdout: expect.stringContaining(`The crewmate of ${timer.key} is pausing`) });
  expect(sentTo(crew, timer.crewmate.tabId)).toEqual([expect.stringContaining("This task is paused.")]);
  expect(await crew.task(["report", "The timer is half done."], timer.crewmate.tabId)).toMatchObject({ exitCode: 0 });
  expect(await stateOf(timer)).toBe("pausing");
  crew.fake.updateAgentTab(timer.crewmate.tabId, { state: "idle" });
  await expect.poll(() => stateOf(timer)).toBe("paused");
  expect(crew.fake.published.filter(({ name }) => name === "tasks.changed").at(-1)?.payload).toMatchObject({ tasks: [{ id: timer.id, projectId: AGENT.projectId }] });

  await crew.restartPomade("run-2", { tabs: true });
  await expect.poll(() => stateOf(sound)).toBe("cut-off");
  expect(await stateOf(timer)).toBe("paused");
  expect(crew.fake.openedAgentTabs).toEqual([]);
  expect(crew.fake.sentAgentTexts).toEqual([]);

  const all = await crew.crew(["continue", "--all"]);
  expect(all).toMatchObject({ exitCode: 0, stderr: "", stdout: expect.stringContaining(`Sent on: ${sound.key}.`) });
  // In the tab it had, with no project brought to the front.
  const back = crew.fake.agentTabs.filter(({ sessionId }) => sessionId === SECOND_SESSION);
  expect(back).toEqual([expect.objectContaining({ state: "idle" })]);
  expect([crew.fake.openedAgentTabs, crew.fake.focusedAgentTabs]).toEqual([[], []]);
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ text }) => text)).toEqual([expect.stringContaining("Before you repeat a step, check what already took effect")]);
  expect(await stateOf(timer)).toBe("paused");

  // One of Crew alone cuts nobody off.
  crew.fake.updateAgentTab(back[0]?.tabId ?? "", { state: "working" });
  await expect.poll(() => stateOf(sound)).toBe("working");
  await crew.stopBackend();
  await crew.startBackend();
  await expect.poll(() => stateOf(sound)).toBe("working");

  expect(await crew.crew(["continue", timer.key])).toMatchObject({ exitCode: 0, stdout: expect.stringContaining(`The crewmate of ${timer.key} goes on.`) });
  await expect.poll(() => crew.fake.sentAgentTexts.at(-1)?.text).toContain("The pause is over.");
  expect(await crew.crew(["continue", timer.key, "--all"])).toMatchObject({ exitCode: 2 });
  expect(await crew.crew(["continue", "--all", "--group", "Nowhere"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("There is no group Nowhere.") });
});

test("a crewmate whose turn ends past $50 is stopped, and goes on once the Owner allows more on Crew's card", async () => {
  const asked: unknown[] = [];
  const crew = await createCrewWorld({
    apps: {
      "pomade-agents": {
        "sessions.get": (params) => {
          asked.push(params);
          return { session: { summary: { costUsd: 61.5 } } };
        },
      },
    },
  });
  try {
    await crew.startBackend();
    expect(await crew.crew(TIMER)).toMatchObject({ exitCode: 0 });
    const { key } = JSON.parse(await readFile(join(crew.tasks, `project-${AGENT.projectId}`, (await taskFolders(crew))[0] ?? "", "task.json"), "utf8")) as Task;
    const stateOf = async (): Promise<string | undefined> => /^crewmate: (.*)$/m.exec((await crew.crew(["show", key])).stdout)?.[1];
    const { crewmate } = await taskIn(crew, key);
    crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
    await expect.poll(async () => (await taskIn(crew, key)).crewmate.sessionId).toBe(CREWMATE_SESSION);
    expect(asked).toEqual([]);
    crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
    await expect.poll(stateOf).toBe("stopped");
    expect(asked).toEqual([{ id: CREWMATE_SESSION }]);
    const { cards } = (await crew.fake.callApi("cards.list", {}, AS_CREW)) as { cards: { cardId: string; title: string }[] };
    expect(cards.map(({ title }) => title)).toEqual(["Add a timer passed its $50 limit"]);
    const cardId = cards[0]?.cardId ?? "";
    expect(await crew.fake.callApi("cards.answer", { cardId, revision: 1, button: "crew-cost-more" }, AS_CREW)).toMatchObject({ status: "answered" });
    await expect.poll(stateOf).not.toBe("stopped");
    expect(crew.fake.agentTabs.filter(({ sessionId }) => sessionId === CREWMATE_SESSION)).toHaveLength(1);
    expect(asked).toHaveLength(1);
  } finally {
    await crew.dispose();
  }
});

test("after /clear the Owner's words on an older card reach the crewmate in its new session, once, which may revise the card; Open agent goes to it", async ({ crew }) => {
  await crew.crew(TIMER);
  const tabId = crew.fake.agentTabs.at(-1)?.tabId ?? "";
  crew.fake.updateAgentTab(tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  const [name = ""] = await taskFolders(crew);
  const record = async (): Promise<Task> => JSON.parse(await readFile(join(crew.tasks, `project-${AGENT.projectId}`, name, "task.json"), "utf8")) as Task;
  await expect.poll(async () => (await record()).crewmate.sessionId).toBe(CREWMATE_SESSION);
  const inTab = { POMADE_TAB_ID: tabId };
  const shown = await crew.card(["emit", "--id", "colour", "--title", "Which colour?", "--body", "<p>Red or blue.</p>", "--actions-json", '[{ "id": "red", "label": "Red", "default": true }, { "id": "blue", "label": "Blue" }]'], inTab);
  expect(shown, shown.stdout).toMatchObject({ exitCode: 0, stderr: "" });
  const cardId = /\((card-[a-z0-9-]+)\)/.exec(shown.stdout)?.[1] ?? "";
  const ask = { projectId: AGENT.projectId, cardId };
  const openAgent = () => crew.fake.callApi("cards.openAgent", ask, AS_CREW);
  const words = (): string[] => sentTo(crew, tabId);

  // Words from before the /clear wait for it.
  crew.fake.setAgentDraft(tabId, true);
  expect(await crew.fake.callApi("cards.comment", { ...ask, revision: 1, words: "Before the clear." }, AS_CREW)).toMatchObject({ status: "sent" });
  await expect.poll(() => crew.fake.callApi("cards.read", ask, AS_CREW)).toMatchObject({ delivery: { status: "waiting", why: "draft" } });
  crew.fake.setAgentDraft(tabId, false);
  crew.fake.updateAgentTab(tabId, { sessionId: SECOND_SESSION, state: "idle" }, "clear");
  await expect.poll(words).toEqual([expect.stringContaining("Before the clear.")]);

  expect(await crew.fake.callApi("cards.comment", { ...ask, revision: 1, words: "After the clear." }, AS_CREW)).toMatchObject({ status: "sent" });
  await expect.poll(words).toEqual([expect.stringContaining("Before the clear."), expect.stringContaining("After the clear.")]);
  expect(await crew.fake.callApi("cards.read", ask, AS_CREW)).toMatchObject({ delivery: { status: "delivered" }, openAgent: { possible: true } });
  expect(await openAgent()).toEqual({ status: "opened", tabId });
  expect(crew.fake.openedAgentTabs).toHaveLength(1);

  const { number } = (await crew.fake.callApi("cards.comment", { ...ask, revision: 1, words: "Green, then." }, AS_CREW)) as { number: number };
  const revise = (env: Record<string, string>) =>
    crew.card(["emit", "--id", cardId, "--title", "Is green right?", "--body", "<p>Green.</p>", "--reply", "Green it is.", "--answers-message", String(number), "--actions-json", '[{ "id": "yes", "label": "Yes", "default": true }, { "id": "no", "label": "No" }]'], env);
  // Another agent's session gains nothing.
  expect(await revise({})).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("another agent put it up") });
  expect(await revise(inTab)).toMatchObject({ exitCode: 0 });
  await expect.poll(words).toHaveLength(3);

  // The words it gets after a restart go to the new session too, and with its tab gone it is opened as Continue opens it.
  await crew.restartPomade("run-2", { tabs: true });
  await expect.poll(async () => /^crewmate: (.*)$/m.exec((await crew.crew(["show", (await record()).key])).stdout)?.[1]).toBe("exited");
  const [back] = crew.fake.agentTabs.filter(({ sessionId }) => sessionId === SECOND_SESSION);
  crew.fake.closeAgentTab(back?.tabId ?? "");
  const { crewmate } = await record();
  const [one, two] = await Promise.all([openAgent(), openAgent()]);
  expect(one).toMatchObject({ status: "opened" });
  expect(two).toEqual(one);
  expect(crew.fake.openedAgentTabs).toEqual([expect.objectContaining({ agentId: crewmate.agentId, sessionId: SECOND_SESSION, mode: "full-autonomy", model: "opus", effort: "medium", crewmate: true })]);
  expect(await crew.fake.callApi("cards.comment", { ...ask, revision: 2, words: "Good." }, AS_CREW)).toMatchObject({ status: "sent" });
  await expect.poll(() => crew.fake.sentAgentTexts).toEqual([{ tabId: (one as { tabId: string }).tabId, text: expect.stringContaining("Good.") }]);
});
