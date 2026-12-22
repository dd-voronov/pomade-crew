// A start's own rules, with git and Pomade as the tests set them: names, refusals, and that whatever stops a
// start, there is either a task with a crewmate or nothing.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { NOTHING_SPAWNED } from "../process/ported/core/pi/crewTools.ts";
import { startedWords } from "../tasks/answerWords.ts";
import type { StartAnswer, StartParams } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { agentsApp, refusal } from "./agentsApp.fixture.ts";
import { branchName, crewmateStarts, type StartHost, type Starts } from "./startCrewmate.ts";
import type { PullRequests } from "./pullRequests.ts";
import { CALLER, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const PARAMS: StartParams = { title: "Add a timer", goal: "A question closes after 30 seconds.", user_words: "Give them a clock!" };

const startsOf = (world: TaskWorld, host: () => StartHost | undefined = () => world.host, ready: PullRequests["ready"] = () => Promise.resolve({ ok: false, reason: "Run `gh auth login` in a terminal." })): Starts =>
  crewmateStarts({ ...world, host, pullRequests: { ready }, say: () => {}, now: () => NOW });
const start = (starts: Starts, params: Partial<StartParams> = {}, projectId = "quizlab"): Promise<StartAnswer> =>
  starts.start({ projectId, params: { ...PARAMS, ...params }, startedBy: { tabId: CALLER.tabId } });
const refusalOf = (answer: StartAnswer): string => (answer.status === "refused" ? answer.refusal : answer.status);
const notes = ({ state }: TaskWorld): string[] => readdirSync(join(state, "starts"));
const only = ({ files }: TaskWorld): TaskRecord => {
  const [folder = "", ...more] = files.folders();
  const read = files.read(folder);
  if (more.length > 0 || read.status !== "ok") throw new Error(`${files.folders().join()}: ${read.status}`);
  return read.task;
};

function expectNothing(world: TaskWorld): void {
  expect(world.files.folders()).toEqual([]);
  expect(world.index.list({}).count).toBe(0);
  expect(world.branches).toEqual(["main"]);
  expect(notes(world)).toEqual([]);
  expect(world.fake.openedAgentTabs).toEqual([]);
}

describe("a start that comes about", () => {
  it("takes the project's rigor unless the start names one", async () => {
    for (const [params, rigor] of [[{}, "reviewed"], [{ rigor: "quick" as const }, "quick"]] as const) {
      const world = await taskWorld();
      crewFile(world, '{ "rigor": "reviewed" }');
      await start(startsOf(world), params);
      expect(only(world).rigor).toBe(rigor);
    }
  });

  it("records the task, and its first event, once its tab is open", async () => {
    const world = await taskWorld();
    const answer = await start(startsOf(world), { rigor: "reviewed", ticket: " T-7 " });
    const task = only(world);
    expect(answer).toMatchObject({ status: "started", key: "QUIZ-1", id: task.id, branch: task.branch });
    expect(task).toMatchObject({
      status: "active",
      rigor: "reviewed",
      ticket: "T-7",
      delivery: "local-only",
      startedBy: { tabId: CALLER.tabId },
      crewmate: { agentId: "claude", tabId: world.fake.agentTabs.at(-1)?.tabId },
      startedAt: NOW,
    });
    expect(task).not.toHaveProperty("agentId");
    const [folder = ""] = world.files.folders();
    expect(world.files.history(folder)).toMatchObject([{ kind: "started", agentId: "claude" }]);
    expect(notes(world)).toEqual([]);
    expect(world.fake.openedAgentTabs[0]?.prompt?.length).toBeLessThan(1000);
  });

  it("numbers a project's tasks on, with a folder that has no record, and gives another project its own key", async () => {
    const world = await taskWorld();
    putTask(world, taskRecord({ key: "QZ-4", seq: 4 }));
    mkdirSync(join(world.files.folder, "project-quizlab/QZ-6-0000000a"));
    const starts = startsOf(world);
    const answers = await Promise.all([start(starts), start(starts), start(starts, {}, "bakery")]);
    expect(answers.map((each) => (each.status === "started" ? each.key : each)).sort()).toEqual(["BAKE-1", "QZ-7", "QZ-8"].sort());
  });

  it("delivers as the call says, else as the project does; an answer needs no GitHub", async () => {
    const world = await taskWorld();
    crewFile(world, '{ "delivery": "direct-pr" }');
    await start(startsOf(world), { delivery: "local-only" });
    expect(only(world).delivery).toBe("local-only");
    const asked = await taskWorld();
    crewFile(asked, '{ "delivery": "direct-pr" }');
    await start(startsOf(asked), { constraints: [{ kind: "read-only" }] });
    expect(only(asked).delivery).toBe("direct-pr");
  });

  it("takes the title from the goal when none is given", async () => {
    const world = await taskWorld();
    await start(startsOf(world), { title: "" });
    expect(only(world).title).toBe(PARAMS.goal);
  });
});

describe("what a crewmate runs on", () => {
  it("is on its tab, on its task and in the answer", async () => {
    const app = agentsApp();
    app.answers.fable = [refusal("used-up")];
    const world = await taskWorld({ apps: { "pomade-agents": app.api } });
    const answer = await start(startsOf(world), { intelligence: "high" });
    expect(world.fake.openedAgentTabs).toMatchObject([{ agentId: "claude", model: "opus", effort: "medium", crewmate: true }]);
    expect(only(world)).toMatchObject({ level: "high", model: "opus", effort: "medium" });
    expect(answer.status === "started" && startedWords(answer)).toContain(
      "The crewmate is the agent `claude` on Opus with the effort Medium, for a task of the level Hard. Fable is used up, so it runs on the model of the level Normal.",
    );
  });

  it("is an agent's own model when it is not Claude's", async () => {
    const world = await taskWorld({ apps: { "pomade-agents": agentsApp().api } });
    const answer = await start(startsOf(world), { agent: "codex" });
    expect(world.fake.openedAgentTabs[0]).toMatchObject({ agentId: "codex" });
    for (const each of [world.fake.openedAgentTabs[0], only(world)]) {
      expect(each).not.toHaveProperty("model");
      expect(each).not.toHaveProperty("effort");
    }
    expect(answer.status === "started" && startedWords(answer)).toContain("The crewmate is the agent `codex` on its own model and effort, for a task of the level Normal.");
  });

  it("is chosen before main is pulled", async () => {
    const app = agentsApp();
    for (const model of ["opus", "fable", "sonnet"]) app.answers[model] = [refusal("used-up")];
    const world = await taskWorld({ apps: { "pomade-agents": app.api } });
    let asked = 0;
    const ready: PullRequests["ready"] = () => Promise.resolve({ ok: true, pulled: (asked += 1) });
    expect(refusalOf(await start(startsOf(world, undefined, ready), { delivery: "direct-pr", main: "pull" }))).toContain("No model is left");
    expect(asked).toBe(0);
    expectNothing(world);
  });
});

describe("a start for a pull request", () => {
  const PULLED: PullRequests["ready"] = (_repo, main) => Promise.resolve(main === "pull" ? { ok: true, pulled: 2 } : { ok: false, reason: "main is behind." });

  it("hands on the captain's answer on main, and says that main was pulled", async () => {
    const world = await taskWorld();
    const starts = startsOf(world, undefined, PULLED);
    expect(refusalOf(await start(starts, { delivery: "direct-pr" }))).toBe(`${NOTHING_SPAWNED} main is behind.`);
    expectNothing(world);
    const answer = await start(starts, { delivery: "direct-pr", main: "pull" });
    expect(answer).toMatchObject({ status: "started", pulled: 2 });
    expect(answer.status === "started" && startedWords(answer)).toContain("The local main was pulled first, 2 commits.");
  });

  it("says that main stays pulled when it stops after that", async () => {
    const world = await taskWorld();
    const refusal = refusalOf(await start(startsOf(world, undefined, PULLED), { delivery: "direct-pr", main: "pull", agent: "nobody" }));
    expect(refusal).toContain('Pomade cannot start the agent "nobody"');
    expect(refusal).toContain("Before that the local main was pulled, 2 commits, and it stays so.");
    expectNothing(world);
  });

  it("is the only one that pulls: another does not start as if it had", async () => {
    const world = await taskWorld();
    const starts = startsOf(world, undefined, PULLED);
    for (const params of [{}, { delivery: "direct-pr", constraints: [{ kind: "read-only" }] }] as Partial<StartParams>[]) {
      expect(refusalOf(await start(starts, { ...params, main: "pull" }))).toContain("`--main pull` is for a change delivered as a pull request");
    }
    expectNothing(world);
    expect((await start(starts, { main: "as-is" })).status).toBe("started");
  });
});

describe("a start that does not", () => {
  it.each<[string, (world: TaskWorld) => Partial<StartParams>, string]>([
    ["a project that is no repository", (world) => ((world.fails.repo = "it is in no git repository."), {}), "it is in no git repository."],
    ["a pull request project whose GitHub cannot be reached", (world) => (crewFile(world, '{ "delivery": "direct-pr" }'), {}), "Run `gh auth login`"],
    ["a delivery asked for this work alone that cannot be done", () => ({ delivery: "direct-pr" }), "Run `gh auth login`"],
    ["broken settings", (world) => (crewFile(world, "{"), {}), "settings.json cannot be read"],
    ["a worktree that cannot be made", (world) => ((world.fails.worktree = "There is no main branch here."), {}), "There is no main branch here."],
    ["premium the captain did not ask for", () => ({ intelligence: "premium" }), "make the call again with `--premium-ask`"],
    ["an agent the project does not offer", (world) => (world.fake.updateProject("quizlab", { visibleAgents: ["codex"] }), {}), 'This project does not offer the agent "claude", so Pomade did not start it.'],
    ["an agent that is not in the roster", () => ({ agent: "nobody" }), 'Pomade cannot start the agent "nobody"'],
  ])("%s leaves nothing and says why", async (_what, set, words) => {
    const world = await taskWorld();
    const refusal = refusalOf(await start(startsOf(world), set(world)));
    expect(refusal.startsWith(NOTHING_SPAWNED)).toBe(true);
    expect(refusal).toContain(words);
    expectNothing(world);
  });

  it("asks for Pomade when it is away", async () => {
    const world = await taskWorld();
    expect(refusalOf(await start(startsOf(world, () => undefined)))).toContain("Crew is not connected to Pomade.");
    expectNothing(world);
  });

  it("says what stayed when it cannot be undone, and undoes it at the next recovery", async () => {
    const world = await taskWorld();
    world.fails.remove = { ok: false, why: "agents", files: [], reason: "an agent is live there." };
    const starts = startsOf(world);
    expect(refusalOf(await start(starts, { agent: "nobody" }))).toContain("and its worktree are still there: an agent is live there.");
    expect(world.index.list({}).count).toBe(0);
    expect(notes(world)).toHaveLength(1);
    delete world.fails.remove;
    await starts.recover();
    expectNothing(world);
  });
});

function crewFile({ workspace }: TaskWorld, text: string): void {
  mkdirSync(join(workspace, "quizlab/.crew"));
  writeFileSync(join(workspace, "quizlab/.crew/settings.json"), text);
}

describe("a start that was cut short", () => {
  /** Pomade goes away while it is asked to open the tab, which it did or did not do. */
  const lost = (world: TaskWorld, opens: boolean): StartHost => ({
    project: world.host.project,
    state: world.host.state,
    apps: world.host.apps,
    agentTabs: {
      list: () => world.host.agentTabs.list(),
      setTitle: () => Promise.reject(new Error("closed")),
      launch: async (params) => {
        if (opens) await world.host.agentTabs.launch(params);
        throw new Error("closed");
      },
    },
  });

  it("is no task until Crew knows, and is finished when its crewmate is in a tab", async () => {
    const world = await taskWorld();
    expect(refusalOf(await start(startsOf(world, () => lost(world, true))))).toContain("Pomade closed while");
    expect(world.index.list({}).count).toBe(0);
    // The backend starts again.
    const again = startsOf(world);
    await again.recover();
    expect(only(world)).toMatchObject({ status: "active", level: "medium", model: "opus", effort: "medium", crewmate: { agentId: "claude", tabId: world.fake.agentTabs.at(-1)?.tabId } });
    expect(world.fake.agentTabs.at(-1)?.title).toBe("QUIZ-1 Add a timer");
    expect(notes(world)).toEqual([]);
    await again.recover();
    expect(world.asked.filter((each) => each.startsWith("remove"))).toEqual([]);
  });

  it("is undone when it is in none", async () => {
    const world = await taskWorld();
    await start(startsOf(world, () => lost(world, false)));
    expect(notes(world)).toHaveLength(1);
    await startsOf(world).recover();
    expectNothing(world);
  });

  it("keeps its number while it waits", async () => {
    const world = await taskWorld();
    await start(startsOf(world, () => lost(world, true)));
    expect(await start(startsOf(world))).toMatchObject({ key: "QUIZ-2" });
  });

  it("leaves a start that is still on its way alone", async () => {
    const world = await taskWorld();
    const starts = startsOf(world);
    const [answer] = await Promise.all([start(starts), starts.recover()]);
    expect(answer.status).toBe("started");
    expect(world.asked).toHaveLength(1);
  });
});

it("starts a task of the workspace in the workspace's own folder", async () => {
  const world = await taskWorld();
  await start(startsOf(world), {}, WORKSPACE_OWNER_ID);
  expect(readFileSync(join(world.workspace, ".crew/.gitignore"), "utf8")).toBe("*\n");
});

it.each([
  [[], "crew/add-a-timer-0a1b"],
  [["crew/add-a-timer-0a1b"], "crew/add-a-timer-0a1b2"],
  [["crew/add-a-timer-0a1b/more", "crew/add-a-timer-0a1b2"], "crew/add-a-timer-0a1b2c"],
])("names a branch free of %j", (taken, name) => {
  expect(branchName(taskRecord(), taken)).toBe(name);
});
