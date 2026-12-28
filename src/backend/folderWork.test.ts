// Tasks that work in the folder of a project without git: one at a time, the next ones by themselves, and what the
// Owner's Done does there.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { EmitCardParams } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import { APP_ID } from "../app.ts";
import type { EmitAnswer } from "../cards/api.ts";
import type { CrewmateAnswer, StartAnswer, TaskList, TaskReadAnswer } from "../tasks/api.ts";
import { NOW } from "../tasks/record.fixture.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { NO_LINKS } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";
import { setAccess } from "./projectAccess.ts";
import { CALLER, type Crew, crewOf, type TaskWorld, taskWorld } from "./tasks.fixture.ts";
import { taskService } from "./taskService.ts";

type Folder = TaskWorld & {
  crew: () => Crew;
  start: (title: string, params?: object) => Promise<StartAnswer>;
  open: () => Promise<void>;
  call: <Answer>(method: string, request: object) => Promise<Answer>;
  task: (key: string) => Promise<TaskRecord>;
  /** The tab of a task's crewmate, its turn over. */
  rested: (key: string) => Promise<string>;
  restart: () => Crew;
  /** A Group Leader's call: what it is answered, a refusal too. */
  mate: (verb: "create" | "update" | "link" | "settle", params: object) => Promise<string>;
  /** The folders of the tasks that were told to be changed beside their files. */
  changes: string[];
};

async function folder({ opened = true } = {}): Promise<Folder> {
  const world = await taskWorld({ sessions: [1, 2, 3].map((number) => ({ agentId: "claude", sessionId: `s-QUIZ-${number}` })) });
  const changes: string[] = [];
  const over = { taskChanged: (path: string): void => void changes.push(path) };
  world.fails.repo = "It is in no git repository.";
  let crew = crewOf(world, () => NOW, over);
  const { workspace, git, host, fake } = world;
  const agentTabs = (): TaskWorld["host"]["agentTabs"] => host.agentTabs;
  const call = async <Answer>(method: string, request: object): Promise<Answer> => {
    const handlers = {
      ...cardService({ store: crew.cards, workspace, agentTabs, delivery: { deliverAnswer: () => {}, of: () => null }, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: () => {}, now: () => NOW }),
      ...taskService({ ...world, ...crew, agentTabs, now: () => NOW }),
    };
    const handler = handlers[method];
    if (!handler) throw new Error(method);
    return (await handler(request as JsonValue, { from: APP_ID })) as Answer;
  };
  const open = (): Promise<void> => setAccess({ workspace, git }, { id: "quizlab", root: "quizlab" }, "open");
  if (opened) await open();
  const task = async (key: string): Promise<TaskRecord> => {
    const read = await call<TaskReadAnswer>("tasks.read", { task: key });
    if (read.status !== "ok") throw new Error(read.status);
    return read.task;
  };
  return {
    ...world,
    crew: () => crew,
    start: (title, params = {}) => call("tasks.start", { caller: CALLER, params: { title, goal: "The poster is ready.", user_words: "Make it bright!", ...params } }),
    open,
    call,
    task,
    changes,
    mate: async (verb, params) => {
      const answer = await call<CrewmateAnswer>(`tasks.${verb}`, { caller: CALLER, params });
      await crew.queued.settled();
      return answer.status === "answered" ? answer.text : answer.status === "refused" ? answer.refusal : answer.message;
    },
    rested: async (key) => {
      const tabId = (await task(key)).crewmate?.tabId ?? "";
      fake.updateAgentTab(tabId, { state: "idle", sessionId: `s-${key}` });
      crew.crewmates.followAll(await host.agentTabs.list());
      return tabId;
    },
    restart: () => {
      crew.stop();
      return (crew = crewOf(world, () => NOW, over));
    },
  };
}

const NOTE = { title: "The poster is ready", id: "done", body: "<p>One new file.</p>", answering: true } as unknown as EmitCardParams;
const DISCARD = { title: "Drop it?", id: "drop", body: "<p>Not good.</p>", actions: [{ id: "drop", label: "Discard", effect: { kind: "settle", mode: "discard" } }] } as unknown as EmitCardParams;
const statesOf = async ({ call }: Folder): Promise<unknown[]> => (await call<TaskList>("tasks.list", {})).tasks.map((row) => (row.status === "ok" ? [row.key, row.state] : row)).sort();

describe("a start in a project without git", () => {
  it("is refused until the Owner opens the project, with what to ask them", async () => {
    const at = await folder({ opened: false });
    const answer = await at.start("Draw a poster");
    expect(answer.status === "refused" && answer.refusal).toMatch(/QuizLab is read-only for the crew\..*Ask the captain whether to open it.*by telling their group's first mate.*--access open --from message:<id>/s);
    expect(at.files.folders()).toEqual([]);
    await at.open();
    expect(await at.start("Draw a poster")).toMatchObject({ status: "started" });
  });

  it("is refused in a git project the Owner set to read-only", async () => {
    const at = await folder();
    delete at.fails.repo;
    await setAccess(at, { id: "quizlab", root: "quizlab" }, "read-only");
    const answer = await at.start("Draw a poster", { constraints: [{ kind: "read-only" }] });
    expect(answer.status === "refused" && answer.refusal).toContain("the captain has set it so");
  });

  it("runs in the folder itself, with no branch, no worktree and no .crew folder", async () => {
    const at = await folder();
    const answer = await at.start("Draw a poster");
    expect(answer).toMatchObject({ status: "started", worktree: join(at.workspace, "quizlab") });
    const task = await at.task("QUIZ-1");
    expect(task).toMatchObject({ inFolder: true, status: "active" });
    for (const field of ["branch", "worktreeDir", "tabsBefore", "agentId"]) expect(task).not.toHaveProperty(field);
    expect(at.asked).toEqual([]);
    expect(at.fake.agentTabs.at(-1)?.cwd).toBe(join(at.workspace, "quizlab"));
  });

  it("is refused as a pull request", async () => {
    const answer = await (await folder()).start("Draw a poster", { delivery: "direct-pr" });
    expect(answer.status === "refused" && answer.refusal).toContain("cannot be delivered as a pull request");
  });
});

describe("the queue for the folder", () => {
  it("starts the next task once the one before it is closed, in order, also after a restart", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    const second = await at.start("Write the text");
    expect(second).toMatchObject({ status: "queued", key: "QUIZ-2", reason: 'QUIZ-1 "Draw a poster" has the project\'s folder until its task closes or its crewmate is stopped.' });
    expect(await at.start("Print it")).toMatchObject({ status: "queued", key: "QUIZ-3" });
    const tabId = await at.rested("QUIZ-1");
    await at.restart().starts.startQueued();
    // Its turn is over, and the folder is still its own.
    expect(await statesOf(at)).toEqual([["QUIZ-1", "active"], ["QUIZ-2", "open"], ["QUIZ-3", "open"]]);

    const shown = await at.call<EmitAnswer>("cards.emit", { caller: { tabId, projectId: "quizlab" }, params: NOTE });
    if (shown.status !== "shown") throw new Error(JSON.stringify(shown));
    await at.call("cards.answer", { projectId: "quizlab", cardId: shown.cardId, revision: 1, button: "note-done", answers: [] });
    await vi.waitFor(async () => expect(await statesOf(at)).toEqual([["QUIZ-1", "done"], ["QUIZ-2", "active"], ["QUIZ-3", "open"]]));
    expect((await at.task("QUIZ-2")).crewmate?.tabId).not.toBe(tabId);
    expect(at.asked).toEqual([]);
  });

  it("waits for an agent of the Owner's that is at work there, and for none elsewhere", async () => {
    const at = await folder();
    at.fake.updateAgentTab("tab-1", { state: "working" });
    expect(await at.start("Draw a poster")).toMatchObject({ status: "queued", reason: 'An agent is at work in the project\'s folder, in the tab "Group Leader".' });
    await at.crew().starts.startQueued();
    expect(await statesOf(at)).toEqual([["QUIZ-1", "open"]]);
    at.fake.updateAgentTab("tab-1", { state: "working", cwd: join(at.workspace, "bakery") });
    await at.crew().starts.startQueued();
    expect(await statesOf(at)).toEqual([["QUIZ-1", "active"]]);
  });

  it("gives the folder on when the crewmate is stopped, and holds while the project is read-only again", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    await at.rested("QUIZ-1");
    await setAccess(at, { id: "quizlab", root: "quizlab" }, "read-only");
    expect(await at.call("tasks.stop", { task: "QUIZ-1" })).toMatchObject({ status: "stopped", inFolder: true });
    await at.crew().starts.startQueued();
    const read = await at.call<TaskReadAnswer>("tasks.read", { task: "QUIZ-2" });
    expect(read).toMatchObject({ task: { status: "open" }, queued: "The captain has set the project to read-only for the crew." });
    await at.open();
    await at.crew().starts.startQueued();
    expect((await at.task("QUIZ-2")).status).toBe("active");
  });

  it("tells the agent that started it when its turn came and it could not start", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    await at.rested("QUIZ-1");
    await at.call("tasks.stop", { task: "QUIZ-1" });
    vi.spyOn(at.host.agentTabs, "launch").mockRejectedValueOnce(new HostError("not-found", "no such agent"));
    await at.crew().starts.startQueued();
    const row = (await at.call<TaskList>("tasks.list", { state: "open" })).tasks[0];
    expect(row).toMatchObject({ key: "QUIZ-2", state: "open" });
    expect(row).not.toHaveProperty("queued");
    await vi.waitFor(() => expect(at.fake.sentAgentTexts.map(({ text }) => text).join()).toContain('Crew could not start "Write the text" when its turn in the queue came'));
  });

  it("finishes a start that was cut short by the tab that was not there before", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    const task = await at.task("QUIZ-1");
    const { crewmate, ...rest } = task;
    // As a stop between the tab and the record leaves it.
    at.files.remove("project-quizlab/QUIZ-1-" + task.id);
    at.index.followAll();
    mkdirSync(join(at.state, "starts"), { recursive: true });
    writeFileSync(join(at.state, "starts", `${task.id}.json`), JSON.stringify({ ...rest, agentId: "claude", tabsBefore: ["tab-1"] }));
    const crew = at.restart();
    expect(await at.start("Write the text")).toMatchObject({ status: "queued", reason: expect.stringContaining("still finding out") as string });
    await crew.starts.recover();
    expect((await at.task("QUIZ-1")).crewmate?.tabId).toBe(crewmate?.tabId);
    expect(readFileSync(join(at.state, "folder-queue.json"), "utf8")).toContain("QUIZ-2");
  });
});

describe("the cards of a task that works in the folder", () => {
  it("can neither merge nor discard, and a note with Done is shown in their place", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    const caller = { tabId: await at.rested("QUIZ-1"), projectId: "quizlab" };
    const refused = await at.call<EmitAnswer>("cards.emit", { caller, params: DISCARD });
    expect(refused.status === "refused" && refused.refusal).toContain("there is no branch to merge or to discard");
    const read = await at.call<EmitAnswer>("cards.emit", { caller, params: NOTE });
    expect(read).toMatchObject({ status: "shown" });
  });
});

describe("a filed task in a project without git", () => {
  it("is filed while the project is read-only, with nothing made there, and starts in the folder once it is open", async () => {
    const at = await folder({ opened: false });
    expect(await at.mate("create", { title: "Draw a poster", goal: "The poster is ready.", delivery: "direct-pr" })).toContain("cannot be delivered as a pull request");
    expect(await at.mate("create", { title: "Draw a poster", goal: "The poster is ready." })).toContain("QUIZ-1");
    expect(existsSync(join(at.workspace, "quizlab/.crew"))).toBe(false);
    expect(await at.mate("update", { task: "QUIZ-1", start_now: true })).toContain("QuizLab is read-only for the crew.");
    expect(await statesOf(at)).toEqual([["QUIZ-1", "open"]]);
    await at.open();
    expect(await at.mate("update", { task: "QUIZ-1", start_now: true })).toContain("It works in the project's folder itself");
    expect(await at.task("QUIZ-1")).toMatchObject({ status: "active", inFolder: true });
    expect(at.asked).toEqual([]);
  });

  it("waits in the queue once, and starts as it was changed there", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.mate("create", { title: "Write the text", goal: "The text is there." });
    expect(await at.mate("update", { task: "QUIZ-2", start_now: true })).toContain("Crew starts it by itself when the folder is free.");
    expect(at.changes).toContain(taskFolderOf(await at.task("QUIZ-2")));
    expect(await at.mate("update", { task: "QUIZ-2", start_now: true })).toContain("QUIZ-2 is in the queue for its project's folder already");
    await at.mate("update", { task: "QUIZ-2", goal: "The text is there in two languages." });
    await at.rested("QUIZ-1");
    await at.call("tasks.stop", { task: "QUIZ-1" });
    at.changes.length = 0;
    await at.crew().starts.startQueued();
    const task = await at.task("QUIZ-2");
    expect(task).toMatchObject({ status: "active", intent: { goal: "The text is there in two languages." } });
    expect(at.changes).toContain(taskFolderOf(task));
    expect(readFileSync(join(at.files.folder, taskFolderOf(task), "brief.md"), "utf8")).toContain("in two languages");
    expect(at.fake.agentTabs).toHaveLength(2);
  });

  it("that starts by itself goes through the same queue, and never starts beside another", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.mate("create", { title: "Write the text", goal: "The text is there.", blocked_by: ["QUIZ-1"], start_policy: "when-ready" });
    await at.start("Print it");
    await at.rested("QUIZ-1");
    expect(await at.mate("settle", { task_id: "QUIZ-1", mode: "done", captain_words: "It is fine.", closing_sentence: "The poster is ready." })).toContain("QUIZ-1");
    await vi.waitFor(async () => expect((await statesOf(at)).filter((row) => (row as string[])[1] === "active")).toHaveLength(1));
    await at.crew().queued.settled();
    await at.crew().starts.startQueued();
    expect((await statesOf(at)).map((row) => (row as string[])[1]).sort()).toEqual(["active", "done", "open"]);
    const waiting = (await at.call<TaskList>("tasks.list", { state: "open" })).tasks[0];
    expect(waiting).toMatchObject({ queued: expect.stringContaining("has the project's folder") as string });
    expect(at.fake.sentAgentTexts.map(({ text }) => text).join()).not.toContain("could not start");
  });

  it("leaves the queue when its start policy is given", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    await at.start("Print it");
    await at.mate("update", { task: "QUIZ-2", start_policy: "when-ready", blocked_by: ["QUIZ-3"] });
    expect(await at.task("QUIZ-2")).toMatchObject({ status: "open", startPolicy: "when-ready" });
    expect(at.crew().starts.queued(taskFolderOf(await at.task("QUIZ-2")))).toBeUndefined();
    expect(await at.mate("update", { task: "QUIZ-3", start_policy: "on-request" })).toContain("start policy on-request");
    expect(at.crew().starts.queued(taskFolderOf(await at.task("QUIZ-3")))).toBeUndefined();
  });

  it("lets those behind it go first while it waits on another task", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    await at.start("Print it");
    await at.mate("link", { from: "QUIZ-3", to: "QUIZ-2", type: "blocks" });
    await at.rested("QUIZ-1");
    await at.call("tasks.stop", { task: "QUIZ-1" });
    await at.crew().starts.startQueued();
    expect(await statesOf(at)).toEqual([["QUIZ-1", "active"], ["QUIZ-2", "open"], ["QUIZ-3", "active"]]);
    expect(await at.call("tasks.read", { task: "QUIZ-2" })).toMatchObject({ queued: 'It waits on QUIZ-3 "Print it".' });
  });
});

describe("closing a task that works in the folder", () => {
  it("as discarded ends the crewmate and leaves every file, and the next one starts", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    writeFileSync(join(at.workspace, "quizlab/poster.md"), "Half a poster.");
    const tabId = await at.rested("QUIZ-1");
    expect(await at.mate("settle", { task_id: "QUIZ-1", mode: "discard", closing_sentence: "The poster is not needed." })).toBe("Discarded. What was changed in the project's folder stays: there is no undo.");
    expect(readFileSync(join(at.workspace, "quizlab/poster.md"), "utf8")).toBe("Half a poster.");
    expect(at.fake.agentTabs.some((tab) => tab.tabId === tabId)).toBe(false);
    expect(at.asked).toEqual([]);
    await vi.waitFor(async () => expect(await statesOf(at)).toEqual([["QUIZ-1", "dropped"], ["QUIZ-2", "active"]]));
  });

  it("takes one that waits out of the queue", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    await at.start("Print it");
    await at.mate("settle", { task_id: "QUIZ-2", mode: "discard", closing_sentence: "No text is needed." });
    await at.mate("update", { task: "QUIZ-3", drop: true, reason: "Nobody prints it." });
    expect(JSON.parse(readFileSync(join(at.state, "folder-queue.json"), "utf8"))).toEqual([]);
    expect(await statesOf(at)).toEqual([["QUIZ-1", "active"], ["QUIZ-2", "dropped"], ["QUIZ-3", "dropped"]]);
  });
});

describe("sending on a crewmate that works in the folder", () => {
  it("is refused while another crewmate has the folder, and goes once it is free", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    await at.rested("QUIZ-1");
    await at.call("tasks.stop", { task: "QUIZ-1" });
    await at.crew().starts.startQueued();
    await at.rested("QUIZ-2");
    const resumed = at.fake.agentTabs.length;
    expect(await at.call("tasks.continue", { task: "QUIZ-1" })).toEqual({ status: "refused", refusal: 'The crewmate of QUIZ-1 was not sent on. One crewmate at a time works in the project\'s folder. QUIZ-2 "Write the text" has the project\'s folder until its task closes or its crewmate is stopped.' });
    expect(at.fake.agentTabs).toHaveLength(resumed);
    expect(await at.call("tasks.read", { task: "QUIZ-1" })).toMatchObject({ held: { state: "stopped" } });
    await at.call("tasks.stop", { task: "QUIZ-2" });
    expect(await at.call("tasks.continue", { task: "QUIZ-1" })).toMatchObject({ status: "sent-on" });
    expect(await at.call("tasks.continue", { task: "QUIZ-2" })).toMatchObject({ status: "refused", refusal: expect.stringContaining('QUIZ-1 "Draw a poster" has') as string });
  });

  it("is refused while an agent of the Owner's is at work there", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.rested("QUIZ-1");
    await at.call("tasks.stop", { task: "QUIZ-1" });
    at.fake.updateAgentTab("tab-1", { state: "working" });
    expect(await at.call("tasks.continue", { task: "QUIZ-1" })).toMatchObject({ status: "refused", refusal: expect.stringContaining('in the tab "Group Leader"') as string });
  });

  it("finds the folder its own after a restart cut it off, whoever is at work there", async () => {
    const at = await folder();
    await at.start("Draw a poster");
    await at.start("Write the text");
    at.fake.updateAgentTab(await at.rested("QUIZ-1"), { state: "exited" });
    at.fake.updateAgentTab("tab-1", { state: "working" });
    await at.crew().starts.startQueued();
    expect(await statesOf(at)).toEqual([["QUIZ-1", "active"], ["QUIZ-2", "open"]]);
    expect(await at.call("tasks.continue", { task: "QUIZ-1" })).toMatchObject({ status: "sent-on" });
  });
});
