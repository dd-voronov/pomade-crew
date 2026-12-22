// A crewmate's calls on its own task: what each writes, what it answers, and that a refused one changes nothing.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { cardPaths, type EmitCardParams, type SavedCard } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import type { CrewmateAnswer, TaskEvent } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { savedCard } from "./cards.fixture.ts";
import type { CrewmateCalls } from "./crewmateCalls.ts";
import { type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const MATE = { tabId: "tab-2", projectId: "quizlab" };
const OTHER = { id: "00000002", key: "QUIZ-2", seq: 2, title: "Play a sound", worktreeDir: "w2", branch: "crew/sound", crewmate: { agentId: "claude", tabId: "tab-3" } };
const SCHEMA = { type: "object", required: ["seconds"], properties: { seconds: { type: "integer" } } };
const DONE = "A question closes after 30 seconds. The timer's tests pass.";

type World = TaskWorld & Crew & { folder: string; call: (verb: keyof CrewmateCalls, params: object, caller?: typeof MATE) => Promise<CrewmateAnswer>; task: () => TaskRecord; history: () => TaskEvent[] };

/** The task QUIZ-1 with its crewmate at work in the tab `tab-2`. */
async function world(fields: Partial<TaskRecord> = {}): Promise<World> {
  const made = await taskWorld();
  const task = taskRecord({ startedBy: { tabId: "tab-1", sessionId: "s-1" }, crewmate: { agentId: "claude", tabId: "tab-2" }, ...fields });
  const folder = putTask(made, task);
  const crew = crewOf(made, () => NOW);
  return {
    ...made,
    ...crew,
    folder,
    call: async (verb, params, caller = MATE) => crew.crewmateCalls[verb](caller, params, await made.host.agentTabs.list()),
    task: () => {
      const read = made.files.read(folder);
      if (read.status !== "ok") throw new Error(read.status);
      return read.task;
    },
    history: () => made.files.history(folder),
  };
}

/** A card the crewmate wrote. */
function putCard({ cards }: World, id: string, params: Partial<EmitCardParams>, change: (saved: SavedCard) => SavedCard = (saved) => saved): string {
  const made = savedCard(id, params);
  const saved = change({ ...made, card: { ...made.card, taskId: taskRecord().id } });
  const place = { owner: saved.owner, cardId: saved.card.id };
  const path = join(cards.files.folder, cardPaths(place).card);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(saved));
  cards.agents.keep(place, { tabId: MATE.tabId, sessionId: null, agentId: "claude", cwd: null });
  cards.index.followAll();
  return saved.card.id;
}

describe("report", () => {
  it("keeps the report whole on the task, with a readable copy", async () => {
    const { call, history, files, folder } = await world();
    const answer = await call("report", { text: `${DONE}\n\nRisk: none.`, summary: "The timer\n works." });
    expect(answer).toEqual({ status: "answered", text: expect.stringMatching(/^Reported\. It goes on your task's record when this turn ends/) });
    expect(history()).toEqual([{ at: NOW, kind: "report", text: `${DONE}\n\nRisk: none.`, summary: "The timer works.", file: "report-1.md", declared: {} }]);
    expect(readFileSync(join(files.folder, folder, "report-1.md"), "utf8")).toContain(`${DONE}\n\nRisk: none.`);
  });

  it.each<[string, object, string]>([
    ["an empty report", { text: " " }, "text is required: what you finished, found, or are blocked on."],
    ["one word", { text: "Done." }, "Report refused: it has fewer than 2 words. Write it again in plain words."],
    ["a finish with a wait", { text: DONE, finished: true, waiting_on_captain: { reason: "read it" } }, "Report refused: pass waiting_on_captain or finished, not both."],
    ["a finish with a check-back", { text: DONE, finished: true, check_back: { minutes: 5, waiting_for: "the build" } }, "Report refused: check_back is your own next look"],
    ["an ask with no words", { text: DONE, needs_firstmate: " " }, "Report refused: needs_firstmate needs a reason"],
    ["a check-back in no time", { text: DONE, check_back: { minutes: 0, waiting_for: "the build" } }, "Report refused: check_back minutes must be a number above 0"],
    ["a check-back for nothing", { text: DONE, check_back: { minutes: 5, waiting_for: "" } }, "Report refused: check_back needs waiting_for"],
    ["a wait with no reason", { text: DONE, waiting_on_captain: { reason: " " } }, "Report refused: waiting_on_captain needs a reason"],
    ["a wait on a card there is not", { text: DONE, waiting_on_captain: { reason: "read it", card_id: "timer" } }, 'Report refused: "timer" is not an open card of yours, and no card of yours is open. Omit card_id.'],
    ["a stop with no reason", { text: DONE, stop: { why: "", until: "the Owner says so", owner: "captain" } }, "Report refused: stop needs why"],
    ["a stop with a finish", { text: DONE, finished: true, stop: { why: "a", until: "b", owner: "captain" } }, "Report refused: stop is your task's wait"],
    ["a stop for a task it does not name", { text: DONE, stop: { why: "a", until: "b", owner: "task" } }, "Report refused: stop owner task needs the task"],
    ["a wait on its own task", { text: DONE, waits_on: ["QUIZ-1"] }, "Report refused: waits_on names your own task, QUIZ-1."],
    ["a wait on a task there is not", { text: DONE, waits_on: ["QUIZ-9"] }, 'Report refused: waits_on names "QUIZ-9", which is no task. Search with pomade-crew-task tasks and pass its key.'],
    ["a wait on a closed task", { text: DONE, waits_on: ["QUIZ-3"] }, "Report refused: waits_on names QUIZ-3, which is done"],
    ["a wait with a finish", { text: DONE, finished: true, waits_on: ["QUIZ-2"] }, "Report refused: waits_on names work your task still waits on"],
    ["a circle of waits", { text: DONE, waits_on: ["QUIZ-2"] }, "Report refused: Circular wait: QUIZ-1 → QUIZ-2 → QUIZ-1."],
    ["ratings with no finish", { text: DONE, risk: { undo: { level: "low", why: "One revert." } } }, "Report refused: risk rates finished work"],
    ["a rating with no reason", { text: DONE, finished: true, risk: { undo: { level: "low", why: " " } } }, "Report refused: the why of undo in risk is one line"],
    ["no result", { text: DONE }, "Report refused: result is missing."],
    ["a result that does not fit", { text: DONE, result: { seconds: "ten" } }, "Report refused: result"],
  ])("refuses %s in Infinitary's words, and changes nothing", async (what, params, refusal) => {
    const made = await world(what.includes("result") ? { resultSchema: SCHEMA } : {});
    putTask(made, taskRecord({ ...OTHER, waitsOn: ["0a1b2c3d"] }));
    putTask(made, taskRecord({ id: "00000003", key: "QUIZ-3", seq: 3, status: "done" }));
    const before = made.task();
    expect(await made.call("report", params)).toEqual({ status: "refused", refusal: expect.stringContaining(refusal) });
    expect(made.task()).toEqual(before);
    expect(made.history()).toEqual([]);
    expect(made.files.text(`${made.folder}/report-1.md`)).toBeUndefined();
    expect(made.fake.sentAgentTexts).toEqual([]);
  });

  it("keeps the ratings of finished work, and the commit it speaks of", async () => {
    const made = await world({ repoDir: "quizlab", worktreeDir: "quizlab/.pomade/crew-timer", branch: "crew/timer" });
    made.commit("crew/timer", "1111111");
    const risk = { undo: { level: "low", why: "One revert." } };
    expect(await made.call("report", { text: DONE, finished: true, risk })).toMatchObject({ status: "answered" });
    expect(made.history()).toMatchObject([{ kind: "report", head: "1111111", declared: { finished: true, risk } }]);
    expect(await made.call("report", { text: DONE, finished: true, risk: { undo: { level: "none", why: "x" } } })).toMatchObject({ status: "invalid" });
  });

  it("takes a report with no result when it hands the turn on, and keeps one that fits", async () => {
    const { call, history } = await world({ resultSchema: SCHEMA });
    expect(await call("report", { text: DONE, check_back: { minutes: 5, waiting_for: "the build" } })).toMatchObject({ status: "answered" });
    expect(await call("report", { text: DONE, result: { seconds: 30 } })).toMatchObject({ status: "answered" });
    expect(history()).toMatchObject([{ declared: { checkBack: { minutes: 5 } } }, { file: "report-2.md", declared: { result: { seconds: 30 } } }]);
  });

  it("refuses a call of another shape, naming the field", async () => {
    const { call } = await world();
    expect(await call("report", { text: DONE, validation: {} })).toEqual({ status: "invalid", message: "report refused: validation is no field of the call" });
    expect(await call("report", {})).toEqual({ status: "invalid", message: "report refused: text is missing" });
  });

  it("records a wait once, and says what holds it", async () => {
    const made = await world();
    putTask(made, taskRecord(OTHER));
    expect(await made.call("report", { text: DONE, waits_on: ["quiz-2", "00000002"] })).toMatchObject({ text: expect.stringContaining("Recorded: your task waits on QUIZ-2.") });
    expect(made.task().waitsOn).toEqual(["00000002"]);
    expect(await made.call("report", { text: DONE, waits_on: ["QUIZ-2"] })).toMatchObject({ text: expect.stringContaining("Already recorded: your task waits on QUIZ-2.") });
    expect(made.task().waitsOn).toEqual(["00000002"]);
  });

  it("names the crewmate's open card by its short id too, and tells of one that has closed", async () => {
    const made = await world();
    const wait = (card_id: string): Promise<CrewmateAnswer> => made.call("report", { text: DONE, waiting_on_captain: { reason: "read it", card_id } });
    const id = putCard(made, "timer", {}, (saved) => ({ ...saved, state: "withdrawn", withdrawn: { at: NOW } }) as SavedCard);
    expect(await wait(id)).toMatchObject({ status: "answered", text: expect.stringContaining(`Your card "${id}" is already closed, so the wait names no card. No card of yours is up`) });
    const open = putCard(made, "sound", {});
    expect(await wait(open)).toMatchObject({ status: "answered" });
    expect(made.history().at(-1)).toMatchObject({ declared: { waitingOnCaptain: { reason: "read it", cardId: open } } });
    expect(await wait(id)).toMatchObject({ status: "refused", refusal: expect.stringContaining(`Your open card is "${open}"`) });
  });

  it("does not close the task when the work is finished", async () => {
    const { call, task } = await world();
    expect(await call("report", { text: DONE, finished: true })).toMatchObject({ text: "Reported. The first mate hears it when this turn ends and closes your task." });
    expect(task().status).toBe("active");
  });
});

describe("the caller", () => {
  it.each(["report", "progress", "followup"] as const)("of %s is refused when it is no task's crewmate", async (verb) => {
    const { call, history, index } = await world();
    const params = verb === "followup" ? { title: "Mute the tick", goal: "It is quiet.", why: "It is loud." } : { text: DONE };
    expect(await call(verb, params, { tabId: "tab-1", projectId: "quizlab" })).toEqual({ status: "refused", refusal: expect.stringContaining("This terminal's agent is no task's crewmate") });
    expect(history()).toEqual([]);
    expect(index.list({}).count).toBe(1);
  });

  it("is told by its session, and not by a tab that is on another one", async () => {
    const { call, fake, host } = await world({ crewmate: { agentId: "claude", tabId: "tab-9", sessionId: "s-1" } });
    expect(await call("progress", { text: "Wrote the timer." }, { tabId: "tab-1", projectId: "quizlab" })).toMatchObject({ status: "answered" });
    fake.updateAgentTab("tab-1", { sessionId: "s-7" });
    expect((await host.agentTabs.list())[0]?.sessionId).toBe("s-7");
    expect(await call("progress", { text: "Wrote the timer." }, { tabId: "tab-1", projectId: "quizlab" })).toMatchObject({ status: "refused" });
  });

  it("whose task has closed is told so", async () => {
    const { call } = await world({ status: "done" });
    expect(await call("report", { text: DONE })).toEqual({ status: "refused", refusal: "Nothing was recorded. Your task QUIZ-1 is done." });
  });
});

describe("progress", () => {
  const PLAN = [
    { label: "Write the timer", short: "Timer", state: "done" },
    { label: "Test it", short: "Tests", state: "current" },
    { label: "Ring a bell", short: "Bell", state: "skipped" },
  ];

  it("writes the line and the plan", async () => {
    const { call, history } = await world();
    expect(await call("progress", { text: "Wrote\nthe timer.", plan: PLAN })).toMatchObject({ text: expect.stringContaining("with your plan: 1 of 2 · Test it.") });
    expect(await call("progress", { text: "x".repeat(600) })).toEqual({ status: "answered", text: "Noted on your task's timeline." });
    expect(history()).toMatchObject([{ kind: "progress", text: "Wrote the timer.", plan: PLAN }, { text: "x".repeat(500) }]);
  });

  it.each<[string, object, string]>([
    ["a blank line", { text: " " }, "text is required: one line of progress."],
    ["a plan that is no list", { text: "On it.", plan: "timer, tests" }, "plan was refused: plan must be a list."],
    ["a step in no state", { text: "On it.", plan: [{ label: "Test it", short: "Tests", state: "soon" }] }, "plan was refused: plan[0].state must be one of done, current, next, skipped."],
    ["an empty plan", { text: "On it.", plan: [] }, "plan was refused: plan has no item."],
  ])("refuses %s and writes nothing", async (_what, params, refusal) => {
    const { call, history } = await world();
    expect(await call("progress", params)).toEqual({ status: "refused", refusal: expect.stringContaining(refusal) });
    expect(history()).toEqual([]);
  });
});

describe("followup", () => {
  const TICK = { title: "Mute the tick", goal: "The tick is quiet.", why: "It is loud on the main line." };

  it("files a task nobody has started, linked to the one it was found in", async () => {
    const { call, history, files, index, task } = await world();
    expect(await call("followup", { ...TICK, short_title: "Mute tick" })).toMatchObject({ text: expect.stringContaining('Filed follow-up QUIZ-2 "Mute the tick", discovered from your task and not holding it up.') });
    const [row] = index.named("QUIZ-2");
    const folder = row?.path.replace("/task.json", "") ?? "";
    expect(files.read(folder)).toMatchObject({ task: { status: "open", title: "Mute the tick", shortTitle: "Mute tick", intent: { goal: TICK.goal, userWords: "" }, discoveredFrom: "0a1b2c3d" } });
    expect(files.history(folder)).toEqual([{ at: NOW, kind: "filed", origin: "QUIZ-1", why: TICK.why }]);
    expect(files.text(`${folder}/brief.md`)).toContain(TICK.why);
    expect(files.text(`${folder}/brief.md`)).toContain("pomade-crew-task tasks query (QUIZ-1)");
    expect(history()).toEqual([{ at: NOW, kind: "followup", key: "QUIZ-2", title: "Mute the tick", blocks: false }]);
    expect(task().waitsOn).toBeUndefined();
  });

  it("holds the task when it says it cannot go on without it", async () => {
    const { call, index, task } = await world();
    expect(await call("followup", { ...TICK, blocks_me: true })).toMatchObject({ text: expect.stringContaining("and blocking it") });
    expect(task().waitsOn).toEqual([index.named("QUIZ-2")[0]?.id]);
  });

  it("files one failing test once", async () => {
    const { call, index } = await world();
    expect(await call("followup", { ...TICK, test_failure: true, test_path: "./tests\\tick.test.ts" })).toMatchObject({ status: "answered" });
    expect(await call("followup", { ...TICK, test_failure: true, test_path: "tests/tick.test.ts" })).toEqual({
      status: "answered",
      text: 'Already filed as QUIZ-2 "Mute the tick" for tests/tick.test.ts. Name that key in your report; do not file another.',
    });
    expect(index.list({}).count).toBe(2);
  });

  it.each<[string, object, string]>([
    ["no title", { title: " " }, "title is required."],
    ["a title too long", { title: "Mute the tick ".repeat(8) }, "Nothing was filed. "],
    ["a short title too long", { short_title: "Mute the loud tick" }, "Nothing was filed. The short title is 4 words"],
    ["no goal", { goal: "" }, "goal is required"],
    ["no reason", { why: "" }, "why is required"],
    ["a test failure with no test", { test_failure: true }, "test_path is required when the follow-up is a test failure."],
  ])("refuses %s and files nothing", async (_what, params, refusal) => {
    const { call, history, index } = await world();
    expect(await call("followup", { ...TICK, ...params })).toEqual({ status: "refused", refusal: expect.stringContaining(refusal) });
    expect(history()).toEqual([]);
    expect(index.list({}).count).toBe(1);
  });
});
