// The Group Leader's calls on tasks: what each writes and answers, that a refused one changes nothing, and how a
// filed task starts, by an agent or by itself.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { cardPaths, type EmitCardParams } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import type { CrewmateAnswer, TaskEvent } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { savedCard } from "./cards.fixture.ts";
import type { CrewPartsOptions } from "./crewParts.ts";
import type { GroupLeaderCalls } from "./groupLeaderCalls.ts";
import type { PullRequests } from "./pullRequests.ts";
import { CALLER, type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

type World = TaskWorld & {
  crew: Crew;
  call: (verb: keyof GroupLeaderCalls, params: object, caller?: typeof CALLER) => Promise<CrewmateAnswer>;
  task: (key: string) => TaskRecord;
  history: (key: string) => TaskEvent[];
  file: (title: string, more?: object) => Promise<string>;
  /** The queued starts have come about or not. */
  settled: () => Promise<void>;
};

async function world(over: Partial<CrewPartsOptions> = {}, before: (made: TaskWorld) => void | Promise<void> = () => {}): Promise<World> {
  const made = await taskWorld();
  await before(made);
  const crew = crewOf(made, () => NOW, over);
  const folderOf = (key: string): string => made.index.named(key)[0]?.path.replace("/task.json", "") ?? "";
  const call: World["call"] = (verb, params, caller = CALLER) => crew.groupLeaderCalls[verb](caller, params);
  return {
    ...made,
    crew,
    call,
    task: (key) => {
      const read = made.files.read(folderOf(key));
      if (read.status !== "ok") throw new Error(`${key}: ${read.status}`);
      return read.task;
    },
    history: (key) => made.files.history(folderOf(key)),
    file: async (title, more = {}) => textOf(await call("create", { title, goal: `${title}.`, ...more })),
    settled: () => crew.queued.settled(),
  };
}

const textOf = (answer: CrewmateAnswer): string => (answer.status === "answered" ? answer.text : JSON.stringify(answer));
const refusalOf = (answer: CrewmateAnswer): string => (answer.status === "refused" ? answer.refusal : JSON.stringify(answer));

/** The task QUIZ-1 at work, with one commit on its branch and its crewmate idle in its tab. */
async function atWork(made: TaskWorld, fields: Partial<TaskRecord> = {}): Promise<void> {
  const { tabId } = await made.host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", prompt: "Go.", background: true });
  made.fake.updateAgentTab(tabId, { state: "idle", sessionId: "c-1" });
  made.branches.push("crew/timer");
  made.commit("crew/timer", "1111111");
  putTask(made, taskRecord({ repoDir: "quizlab", worktreeDir: "quizlab/.pomade/crew-timer", branch: "crew/timer", startedBy: { tabId: "tab-1", sessionId: "s-1" }, crewmate: { agentId: "claude", tabId, sessionId: "c-1" }, ...fields }));
}
const mateTab = ({ task }: World): string => task("QUIZ-1").crewmate?.tabId ?? "";
const reported = ({ files, index }: TaskWorld): void => files.addEvent(index.named("QUIZ-1")[0]?.path.replace("/task.json", "") ?? "", { at: NOW, kind: "report", text: "The timer works.", file: "report-1.md", declared: {} });

function putCard({ crew }: World, params: Partial<EmitCardParams>): void {
  const made = savedCard("clock", params);
  const saved = { ...made, card: { ...made.card, taskId: taskRecord().id } };
  const place = { owner: saved.owner, cardId: saved.card.id };
  const path = join(crew.cards.files.folder, cardPaths(place).card);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(saved));
  crew.cards.index.followAll();
}

describe("create", () => {
  it("takes the project's rigor unless the call names one", async () => {
    const { file, task, workspace } = await world();
    mkdirSync(join(workspace, "quizlab/.crew"), { recursive: true });
    writeFileSync(join(workspace, "quizlab/.crew/settings.json"), '{ "rigor": "reviewed" }');
    await file("Add a timer");
    await file("Add a clock", { rigor: "quick" });
    expect([task("QUIZ-1").rigor, task("QUIZ-2").rigor]).toEqual(["reviewed", "quick"]);
  });

  it("files a task nobody has started, with its brief and no branch or tab", async () => {
    const { file, task, history, files, branches, fake } = await world();
    expect(await file("Add a quiz timer", { short_title: "Quiz timer", user_words: "Give them a clock!", intelligence: "high", ticket: " T-7 " })).toMatch(/^Planned QUIZ-1 "Add a quiz timer" \(task_id [0-9a-f]{8}\) - nobody works on it until an agent starts it\.$/);
    const made = task("QUIZ-1");
    expect(made).toMatchObject({ status: "open", shortTitle: "Quiz timer", level: "high", ticket: "T-7", delivery: "local-only", repoDir: "quizlab", intent: { goal: "Add a quiz timer.", userWords: "Give them a clock!" } });
    expect(made).not.toHaveProperty("startedBy");
    expect(history("QUIZ-1")).toEqual([{ at: NOW, by: "tab-1", kind: "created" }]);
    expect(readFileSync(join(files.folder, `project-quizlab/QUIZ-1-${made.id}/brief.md`), "utf8")).toContain("Give them a clock!");
    expect(branches).toEqual(["main"]);
    expect(fake.openedAgentTabs).toEqual([]);
  });

  it.each<[string, object, string]>([
    ["no title", { title: " " }, "title"],
    ["a title too long", { title: "Add a timer ".repeat(10) }, "Nothing was filed. "],
    ["a short title too long", { short_title: "A timer for each quiz question" }, "Nothing was filed. "],
    ["no goal", { goal: "" }, "Nothing was filed. goal is required"],
    ["a premium nobody asked for", { intelligence: "premium" }, "Nothing was filed. "],
    ["a queued start with no waits said", { start_policy: "when-ready" }, "Nothing was filed. Queued work must declare blocked_by in this call, as pomade-crew-task create's blocked_by says."],
    ["a wait on a task there is not", { blocked_by: ["QUIZ-9"] }, 'Unknown task "QUIZ-9" in blocked_by. Use a task id or key from the context\'s crew, pomade-crew status, or '],
    ["a result shape that is none", { result_schema: { type: "nonsense" } }, "Nothing was filed. "],
  ])("refuses %s, and files nothing", async (_what, params, refusal) => {
    const { call, files } = await world();
    expect(refusalOf(await call("create", { title: "Add a quiz timer", goal: "It ticks.", ...params }))).toContain(refusal);
    expect(files.folders()).toEqual([]);
  });

  it("refuses a field it does not have", async () => {
    expect(await (await world()).call("create", { title: "A", goal: "b", priority: 1 })).toMatchObject({ status: "invalid", message: expect.stringMatching(/^create refused: /) });
  });
});

describe("update", () => {
  it("changes a filed task and its brief, and says what changed", async () => {
    const { file, call, task, files, history } = await world();
    await file("Add a quiz timer", { short_title: "Quiz timer" });
    await file("Store the scores");
    expect(textOf(await call("update", { task: "QUIZ-1", title: "Add a clock", goal: "It ticks loudly.", blocked_by: ["QUIZ-2"], rigor: "reviewed" }))).toBe('Updated QUIZ-1: title "Add a clock", short title cleared, goal "It ticks loudly.", waits for QUIZ-2, rigor reviewed.');
    const made = task("QUIZ-1");
    expect(made).toMatchObject({ title: "Add a clock", rigor: "reviewed", waitsOn: [task("QUIZ-2").id] });
    expect(made).not.toHaveProperty("shortTitle");
    expect(readFileSync(join(files.folder, `project-quizlab/QUIZ-1-${made.id}/brief.md`), "utf8")).toContain("It ticks loudly.");
    expect(history("QUIZ-1").at(-1)).toMatchObject({ kind: "changed" });
    expect(textOf(await call("update", { task: "QUIZ-1", rigor: "reviewed" }))).toBe("QUIZ-1 is unchanged.");
  });

  it("starts a filed task as a fresh start does: its model by its difficulty, its record and its links kept", async () => {
    const { file, call, task, history, fake, branches } = await world();
    await file("Store the scores");
    await file("Add a quiz timer", { intelligence: "low", user_words: "Give them a clock!" });
    await call("link", { from: "QUIZ-2", to: "QUIZ-1", type: "related" });
    const before = task("QUIZ-2");
    expect(textOf(await call("update", { task: "QUIZ-2", title: "Add a clock", start_now: true }))).toMatch(/^Updated QUIZ-2: title "Add a clock"\.\n[\s\S]*QUIZ-2[\s\S]*Its worktree is /);
    const after = task("QUIZ-2");
    expect(after).toMatchObject({ id: before.id, key: "QUIZ-2", status: "active", level: "low", intent: before.intent, relatedTo: before.relatedTo, startedBy: { tabId: "tab-1", sessionId: "s-1" }, createdAt: before.createdAt });
    expect(after.model).toBeDefined();
    expect(fake.openedAgentTabs).toMatchObject([{ model: after.model, effort: after.effort }]);
    expect(branches).toEqual(["main", after.branch]);
    expect(history("QUIZ-2").map(({ kind }) => kind)).toEqual(["created", "changed", "changed", "started"]);
    expect(refusalOf(await call("update", { task: "QUIZ-2", start_now: true }))).toBe('Cannot start QUIZ-2 "Add a clock" now: it is active, not queued work.');
  });

  it("starts no task that waits, and says how the wait ends", async () => {
    const { file, call, task, fake } = await world();
    await file("Store the scores");
    await file("Add a quiz timer", { blocked_by: ["QUIZ-1"] });
    expect(refusalOf(await call("update", { task: "QUIZ-2", start_now: true }))).toMatch(/^Cannot start QUIZ-2 "Add a quiz timer" now: it waits on QUIZ-1 "Store the scores"\. It starts when that work closes, once its start policy is when-ready\./);
    await call("update", { task: "QUIZ-1", drop: true, reason: "Nobody wants scores." });
    expect(refusalOf(await call("update", { task: "QUIZ-2", start_now: true }))).toContain("Dropped work never clears a wait: remove the dead edge blocks QUIZ-1 -> QUIZ-2 with pomade-crew-task link remove.");
    expect(task("QUIZ-2").status).toBe("open");
    expect(fake.openedAgentTabs).toEqual([]);
    await call("link", { from: "QUIZ-1", to: "QUIZ-2", type: "blocks", remove: true });
    await call("update", { task: "QUIZ-2", start_now: true });
    expect(task("QUIZ-2").status).toBe("active");
  });

  it("leaves a filed task as it was when its start fails, and it starts later", async () => {
    const { file, call, task, files, fails, branches, state } = await world();
    await file("Add a quiz timer");
    const before = task("QUIZ-1");
    const folder = `project-quizlab/QUIZ-1-${before.id}`;
    const brief = files.text(`${folder}/brief.md`);
    fails.worktree = "The disk is full.";
    expect(refusalOf(await call("update", { task: "QUIZ-1", start_now: true }))).toContain("The disk is full.");
    expect(task("QUIZ-1")).toEqual(before);
    expect([files.text(`${folder}/brief.md`), files.text(`${folder}/crewmate.md`)]).toEqual([brief, undefined]);
    expect([branches, state]).toEqual([["main"], state]);
    delete fails.worktree;
    await call("update", { task: "QUIZ-1", start_now: true });
    expect(task("QUIZ-1").status).toBe("active");
  });

  it("changes nothing of a task whose start is on its way, and starts it once", async () => {
    const { file, call, fake } = await world();
    await file("Add a quiz timer");
    const [first, second, edit] = await Promise.all([call("update", { task: "QUIZ-1", start_now: true }), call("update", { task: "QUIZ-1", start_now: true }), call("update", { task: "QUIZ-1", title: "Add a clock" })]);
    expect(first.status).toBe("answered");
    expect([refusalOf(second), refusalOf(edit)]).toEqual([expect.stringContaining("is already starting."), expect.stringContaining("is already starting.")]);
    expect(fake.openedAgentTabs).toHaveLength(1);
  });

  it("drops a filed task, and only with a reason", async () => {
    const { file, call, task } = await world();
    await file("Add a quiz timer");
    expect(refusalOf(await call("update", { task: "QUIZ-1", drop: true }))).toBe("reason is required when dropping a task.");
    expect(textOf(await call("update", { task: "QUIZ-1", drop: true, reason: "Nobody wants it." }))).toBe('Dropped QUIZ-1 "Add a quiz timer".');
    expect(task("QUIZ-1")).toMatchObject({ status: "dropped", closedAt: NOW });
    expect(refusalOf(await call("update", { task: "QUIZ-1", title: "A" }))).toBe('QUIZ-1 "Add a quiz timer" is already dropped.');
  });

  it("moves the waits of a dropped task to the one that does its work", async () => {
    const { file, call, task } = await world();
    await file("Add a quiz timer");
    await file("Show the time");
    await file("Play a sound", { blocked_by: ["QUIZ-1"] });
    expect(textOf(await call("update", { task: "QUIZ-1", drop: true, reason: "One clock does.", replaced_by: "QUIZ-2" }))).toBe('Closed QUIZ-1 "Add a quiz timer" as done: QUIZ-2 carries on its work.');
    expect(task("QUIZ-1")).toMatchObject({ status: "done", replacedBy: task("QUIZ-2").id });
    expect(task("QUIZ-3").waitsOn).toEqual([task("QUIZ-2").id]);
  });

  it("drops no task a crewmate works on, and changes no start field of it", async () => {
    const { call, task } = await world({}, atWork);
    expect(refusalOf(await call("update", { task: "QUIZ-1", drop: true, reason: "No." }))).toContain("a crewmate holds it. When another task does QUIZ-1's work itself, close QUIZ-1 with pomade-crew-task settle done");
    expect(refusalOf(await call("update", { task: "QUIZ-1", rigor: "quick" }))).toContain("rigor can only change on open work that has not started, and QUIZ-1 has a crewmate.");
    expect(textOf(await call("update", { task: "QUIZ-1", title: "Add a clock" }))).toContain('Its crewmate is not told: say what it has to know with `pomade-crew send QUIZ-1 "..."`.');
    expect(task("QUIZ-1").title).toBe("Add a clock");
  });
});

describe("a task that starts by itself", () => {
  it("starts at once with nothing to wait for", async () => {
    const { file, task, settled } = await world();
    expect(await file("Add a quiz timer", { start_policy: "when-ready", blocked_by: [] })).toContain("a crewmate starts on it now");
    await settled();
    expect(task("QUIZ-1")).toMatchObject({ status: "active", startedBy: { tabId: "tab-1" } });
    expect(task("QUIZ-1")).not.toHaveProperty("startPolicy");
  });

  it("starts once what it waits on is done, and not when that is dropped", async () => {
    const { file, call, task, settled, crew } = await world();
    await file("Store the scores");
    await file("Show the time");
    expect(await file("Add a quiz timer", { start_policy: "when-ready", blocked_by: ["QUIZ-1"] })).toContain("starts when QUIZ-1 finishes");
    await file("Play a sound", { start_policy: "when-ready", blocked_by: ["QUIZ-2"] });
    await call("settle", { task_id: "QUIZ-1", mode: "done", why: "released", evidence: "version 2 stores them", closing_sentence: "Version 2 stores the scores." });
    await call("settle", { task_id: "QUIZ-2", mode: "discard", closing_sentence: "Nobody wants the time." });
    await settled();
    expect([task("QUIZ-3").status, task("QUIZ-4").status]).toEqual(["active", "open"]);
    const folder = `project-quizlab/QUIZ-4-${task("QUIZ-4").id}`;
    await crew.news.settled(folder);
    expect(crew.news.of(folder)).not.toBeNull();
  });

  it("waits for an agent again when it could not start, and the agent that queued it hears why", async () => {
    const { file, task, history, settled, fails, crew, fake } = await world();
    fails.worktree = "The disk is full.";
    await file("Add a quiz timer", { start_policy: "when-ready", blocked_by: [] });
    await settled();
    expect(task("QUIZ-1")).not.toHaveProperty("startPolicy");
    expect(history("QUIZ-1").at(-1)).toMatchObject({ kind: "not-started", reason: expect.stringContaining("The disk is full.") });
    await crew.news.settled(`project-quizlab/QUIZ-1-${task("QUIZ-1").id}`);
    expect(fake.sentAgentTexts).toMatchObject([{ tabId: "tab-1", text: expect.stringContaining("pomade-crew-task update start_now tries it again") }]);
  });
});

describe("link", () => {
  it("records each kind of link once, and takes it away", async () => {
    const { file, call } = await world();
    await file("Add a quiz timer");
    await file("Store the scores");
    for (const [type, phrase] of [
      ["blocks", "QUIZ-1 blocks QUIZ-2 (QUIZ-2 waits until QUIZ-1 closes)"],
      ["related", "QUIZ-1 is related to QUIZ-2"],
      ["discovered-from", "QUIZ-1 was discovered from QUIZ-2"],
    ]) {
      const link = { from: "QUIZ-1", to: "QUIZ-2", type };
      expect(textOf(await call("link", { ...link, remove: true }))).toBe(`No such link: ${phrase}.`);
      expect(textOf(await call("link", link))).toBe(`Recorded: ${phrase}.`);
      expect(textOf(await call("link", link))).toBe(`${phrase} was already recorded.`);
      expect(textOf(await call("link", { ...link, remove: true }))).toBe(`Removed: ${phrase}.`);
    }
  });

  it("refuses a task with itself, a circle and a dropped carrier", async () => {
    const { file, call, task } = await world();
    await file("Add a quiz timer");
    await file("Store the scores", { blocked_by: ["QUIZ-1"] });
    await file("Show the time");
    await call("update", { task: "QUIZ-3", drop: true, reason: "No." });
    expect(refusalOf(await call("link", { from: "QUIZ-1", to: "QUIZ-1", type: "blocks" }))).toBe("Refused: a task cannot be linked to itself (blocks).");
    expect(refusalOf(await call("link", { from: "QUIZ-2", to: "QUIZ-1", type: "blocks" }))).toMatch(/^Refused: Circular wait: QUIZ-1 → QUIZ-2 → QUIZ-1\./);
    expect(refusalOf(await call("update", { task: "QUIZ-1", blocked_by: ["QUIZ-2"] }))).toContain("Circular wait");
    expect(refusalOf(await call("link", { from: "QUIZ-1", to: "QUIZ-3", type: "replaced-by" }))).toBe("Refused: QUIZ-3 is dropped itself, so it does not do QUIZ-1's work.");
    expect(task("QUIZ-1")).not.toHaveProperty("waitsOn");
  });
});

describe("settle", () => {
  const SENTENCE = { closing_sentence: "Nobody needs the clock any more." };

  it.each<[string, object, string]>([
    ["a merge", { mode: "land" }, 'Merging QUIZ-1 "Add a timer" is not yours to do: autonomy is off for this task (Crew asks before merging). The captain merges it from the crewmate\'s merge card'],
    ["no closing sentence", { mode: "discard" }, "Not closed: discard needs closing_sentence"],
    ["work that is not on main", { mode: "discard", ...SENTENCE }, 'without confirm: 1 commit that were never merged. Discard with confirm to abandon it.'],
    ["no why", { mode: "done", ...SENTENCE }, "as done: name why it is done with why"],
    ["nobody to carry on", { mode: "done", why: "carried_on" }, "carried_on needs carried_by"],
    ["a release with no evidence", { mode: "done", why: "released", ...SENTENCE }, "released needs evidence"],
    ["a result with no evidence", { mode: "done", why: "finished", ...SENTENCE }, "finished needs evidence"],
    ["a merge that names nothing", { mode: "done", why: "merged", ...SENTENCE }, "merged needs delivered_in"],
    ["a delivery nobody can read", { mode: "done", why: "merged", delivered_in: "the timer", ...SENTENCE }, 'delivered_in "the timer" names neither'],
    ["a pull request's number", { mode: "done", why: "merged", delivered_in: "#12", ...SENTENCE }, "Crew does not read a pull request by its number"],
    ["a crewmate that has not reported", { mode: "done", why: "answered" }, "its crewmate has not reported yet."],
  ])("refuses %s, and the task stays at work", async (_what, params, refusal) => {
    const { call, task, asked } = await world({}, atWork);
    expect(refusalOf(await call("settle", { task_id: "QUIZ-1", ...params }))).toContain(refusal);
    expect(task("QUIZ-1").status).toBe("active");
    expect(asked).toEqual([]);
  });

  it.each<[string, string, string]>([
    ["finished", "a result", "its working copy holds work that is not merged"],
    ["merged", "1111111", "does not read merged on the main branch."],
  ])("takes the Group Leader's word for %s only with what shows it", async (why, named, refusal) => {
    const { call } = await world({}, async (made) => {
      await atWork(made);
      reported(made);
    });
    expect(refusalOf(await call("settle", { task_id: "QUIZ-1", mode: "done", why, evidence: "a result", ...(why === "merged" ? { delivered_in: named } : {}), ...SENTENCE }))).toContain(refusal);
  });

  it("holds for a card that asks, an open wait and a crewmate at work; the captain's words pass the first two", async () => {
    const made = await world({}, async (at) => {
      await atWork(at);
      reported(at);
    });
    const { call, file, fake, task, branches } = made;
    const done = { task_id: "QUIZ-1", mode: "done", why: "answered" };
    await file("Store the scores");
    await call("link", { from: "QUIZ-2", to: "QUIZ-1", type: "blocks" });
    expect(refusalOf(await call("settle", done))).toMatch(/^Cannot close QUIZ-1 while it waits on: QUIZ-2/);
    putCard(made, { title: "Which clock?", actions: [{ id: "round", label: "A round one", default: true }, { id: "digital", label: "A digital one" }] });
    expect(refusalOf(await call("settle", done))).toContain('its card "Which clock?" still asks the captain.');
    fake.updateAgentTab(mateTab(made), { state: "working" });
    expect(refusalOf(await call("settle", { ...done, captain_words: "Close it." }))).toContain("its crewmate was not ended.");
    expect(task("QUIZ-1").status).toBe("active");
    fake.updateAgentTab(mateTab(made), { state: "idle" });
    expect(textOf(await call("settle", { ...done, captain_words: "Close it." }))).toBe('Closed QUIZ-1 "Add a timer" as answered on the captain\'s word. Its branch crew/timer stays.');
    expect(task("QUIZ-1").status).toBe("done");
    expect(branches).toContain("crew/timer");
    expect(fake.closedAgentTabs).toHaveLength(1);
    expect(made.crew.cards.index.list({ state: "open" }).count).toBe(0);
  });

  it("discards work the captain gave up, with its crewmate and its branch", async () => {
    const { call, task, history, fake, branches } = await world({}, atWork);
    expect(textOf(await call("settle", { task_id: "QUIZ-1", mode: "discard", confirm: true, ...SENTENCE }))).toBe("Discarded.");
    expect(task("QUIZ-1").status).toBe("dropped");
    expect(history("QUIZ-1").at(-1)).toMatchObject({ kind: "settled", outcome: "dropped", sentence: SENTENCE.closing_sentence });
    expect(branches).toEqual(["main"]);
    expect(fake.closedAgentTabs).toHaveLength(1);
    expect(refusalOf(await call("settle", { task_id: "QUIZ-1", mode: "discard", ...SENTENCE }))).toBe('Task QUIZ-1 "Add a timer" is already dropped; there is nothing to discard.');
  });

  it("deletes no file that is in no commit, also with confirm", async () => {
    const { call, asked, fake } = await world({}, async (made) => {
      await atWork(made);
      made.dirty.set(join(made.workspace, "quizlab/.pomade/crew-timer"), 2);
    });
    expect(refusalOf(await call("settle", { task_id: "QUIZ-1", mode: "discard", confirm: true, ...SENTENCE }))).toContain("2 files in its worktree have changes that are not committed");
    expect([asked, fake.closedAgentTabs]).toEqual([[], []]);
  });

  it("closes the pull request of discarded work, and leaves the one of a done task to the captain", async () => {
    const calls: string[] = [];
    const pullRequests = { mayDrop: () => Promise.resolve({ ok: true }), drop: () => (calls.push("drop"), Promise.resolve({ ok: true })), forget: () => (calls.push("forget"), Promise.resolve()) } as unknown as PullRequests;
    const pull = { delivery: "direct-pr" as const, pullRequest: { number: 12, url: "https://example.test/pull/12" } };
    const discarded = await world({ pullRequests }, (made) => atWork(made, pull));
    expect(textOf(await discarded.call("settle", { task_id: "QUIZ-1", mode: "discard", confirm: true, ...SENTENCE }))).toBe("Discarded. Pull request #12 is closed.");
    const done = await world({ pullRequests }, async (made) => {
      await atWork(made, pull);
      reported(made);
    });
    expect(refusalOf(await done.call("settle", { task_id: "QUIZ-1", mode: "done", why: "answered" }))).toContain("its own pull request #12 is still open.");
    await done.file("Show the time");
    expect(textOf(await done.call("settle", { task_id: "QUIZ-1", mode: "done", why: "carried_on", carried_by: "QUIZ-2" }))).toContain("QUIZ-2 carries on its work. Its own pull request #12 stays open on GitHub");
    expect(calls).toEqual(["drop", "forget"]);
  });

  it("wants to know where the work of a task nobody started went", async () => {
    const { file, call, task, landed } = await world();
    await file("Add a quiz timer");
    const done = { task_id: "QUIZ-1", mode: "done", ...SENTENCE };
    expect(refusalOf(await call("settle", { ...done, why: "finished", evidence: "it ticks" }))).toContain("it has not started, and the close names nowhere else its work went");
    landed.push({ branch: "x", tip: "2222222", message: "", commit: "abcdef1234567890" });
    expect(textOf(await call("settle", { ...done, why: "merged", delivered_in: "abcdef1234567890" }))).toBe('Closed QUIZ-1 "Add a quiz timer" as done. Merged in commit abcdef123456.');
    expect(task("QUIZ-1").status).toBe("done");
  });
});
