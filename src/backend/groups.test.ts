// Projects that go from one top-level group to another, and what that does to the work in them.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import { APP_ID } from "../app.ts";
import type { CardList } from "../cards/api.ts";
import type { DocumentAnswer, GroupAccessAnswer } from "../groups/api.ts";
import type { TaskList } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { NO_LINKS } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";
import type { CrewPartsOptions } from "./crewParts.ts";
import { groupDocuments } from "./groupDocuments.ts";
import { type GroupRowCounts, groupRowCounts } from "./groupRowCounts.ts";
import { groupService } from "./groupService.ts";
import { CALLER, type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";
import { taskService } from "./taskService.ts";

const GROUPS = [
  { id: "g-quiz", name: "Quiz" },
  { id: "g-ios", name: "iOS", parent: "g-quiz" },
  { id: "g-shop", name: "Shop" },
];
const PROJECTS = [
  { id: "quizlab", name: "QuizLab", root: "quizlab", group: "g-quiz" },
  { id: "bakery", name: "Bakery", root: "bakery", group: "g-shop" },
];
const world = (): Promise<TaskWorld> => taskWorld({ groups: GROUPS, projects: PROJECTS });

type Running = Crew & { call: <Answer>(method: string, request: object, from?: string) => Promise<Answer> };
function running(at: TaskWorld, over: Partial<CrewPartsOptions> = {}): Running {
  const crew = crewOf(at, () => NOW, over);
  const { workspace, git, host } = at;
  const agentTabs = (): TaskWorld["host"]["agentTabs"] => host.agentTabs;
  const handlers = {
    ...cardService({ store: crew.cards, workspace, agentTabs, delivery: { deliverAnswer: () => {}, of: () => null }, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: () => {}, now: () => NOW }),
    ...taskService({ ...at, ...crew, agentTabs, now: () => NOW }),
    ...groupService({ workspace, git, groups: crew.groups, documents: groupDocuments(workspace), changed: () => {} }),
  };
  return {
    ...crew,
    call: async <Answer>(method: string, request: object, from = APP_ID) => {
      const handler = handlers[method];
      if (!handler) throw new Error(method);
      return (await handler(request as JsonValue, { from })) as Answer;
    },
  };
}

const START = { caller: CALLER, params: { title: "Add a timer", goal: "A question closes after 30 seconds.", user_words: "Give them a clock!" } };
const keysOf = async ({ call }: Running, groupId: string): Promise<string[]> => (await call<TaskList>("tasks.list", { groupId })).tasks.map(({ key }) => key);
const textsTo = async (at: TaskWorld, { news }: Crew, tabId: string): Promise<string[]> => {
  await Promise.all(at.files.folders().map((folder) => news.settled(folder)));
  return at.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text);
};

describe("a project that goes to another top-level group", () => {
  it("leaves its running task and the task's cards with the group and the agent that started it, and gives new work to the new one", async () => {
    const at = await world();
    const crew = running(at);
    await crew.groups.follow();
    await crew.call("tasks.start", START);
    const { crewmate } = (await crew.call<{ task: { crewmate: { tabId: string } } }>("tasks.read", { task: "QUIZ-1" })).task;
    await crew.call("cards.emit", { caller: { tabId: crewmate.tabId, projectId: "quizlab" }, params: { title: "Which clock?", id: "clock", body: "<p>Round or square.</p>" } });
    at.fake.updateProject("quizlab", { group: "g-shop" });
    await crew.groups.follow();

    expect(await keysOf(crew, "g-quiz")).toEqual(["QUIZ-1"]);
    expect(await keysOf(crew, "g-shop")).toEqual([]);
    expect((await crew.call<CardList>("cards.list", { groupId: "g-quiz" })).count).toBe(1);
    expect((await crew.call<CardList>("cards.list", { groupId: "g-shop" })).count).toBe(0);
    const [text = "", ...more] = await textsTo(at, crew, CALLER.tabId);
    expect(more).toEqual([]);
    expect(text).toContain('The captain moved the project QuizLab to the group Shop. Your task there stays yours until it closes, and its cards with it: QUIZ-1 "Add a timer". New work there is for the group Shop.');

    await crew.call("tasks.start", START);
    expect(await keysOf(crew, "g-shop")).toEqual(["QUIZ-2"]);
    expect(await keysOf(crew, "g-quiz")).toEqual(["QUIZ-1"]);
  });

  it("takes its tasks that nobody has started along, and they start for the new group", async () => {
    const at = await world();
    const crew = running(at);
    await crew.groups.follow();
    await crew.call("tasks.create", { caller: CALLER, params: { title: "Add a timer", goal: "Each question has one." } });
    const groupOf = async (): Promise<unknown> => (await crew.call<{ task: { groupId: unknown } }>("tasks.read", { task: "QUIZ-1" })).task.groupId;
    expect(await groupOf()).toBe("g-quiz");
    at.fake.updateProject("quizlab", { group: "g-shop" });
    await crew.groups.follow();
    expect(await keysOf(crew, "g-shop")).toEqual(["QUIZ-1"]);
    expect(await crew.call("tasks.update", { caller: CALLER, params: { task: "QUIZ-1", start_now: true } })).toMatchObject({ status: "answered" });
    expect(await groupOf()).toBe("g-shop");
    expect(await textsTo(at, crew, CALLER.tabId)).toEqual([]);
  });

  it("is noticed when it went while Crew did not run, and told of once", async () => {
    const at = await world();
    const before = running(at);
    await before.groups.follow();
    putTask(at, taskRecord({ groupId: "g-quiz", startedBy: { tabId: CALLER.tabId, sessionId: "s-1" } }));
    before.stop();
    at.fake.updateProject("quizlab", { group: null });
    const after = running(at);
    await after.groups.follow();
    await after.groups.follow();
    const texts = await textsTo(at, after, CALLER.tabId);
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain("moved the project QuizLab out of every group");
  });

  it("is told to the Group Leaders of both groups, with the next turn the Owner begins", async () => {
    const at = await world();
    const crew = running(at);
    for (const { id } of GROUPS) at.fake.writeFile(`Apps/pomade-crew/groups/${id}/GROUP.md`, "");
    crew.mates.pomadeRuns("start-1");
    await crew.groups.follow();
    for (const group of ["g-quiz", "g-shop"]) await crew.mates.send(group, "Hello");
    await expect.poll(() => ["g-quiz", "g-shop"].map((group) => crew.mates.agentOf(group))).not.toContain(undefined);
    at.fake.updateProject("quizlab", { group: "g-shop" });
    await crew.groups.follow();
    const textsOf = (group: string) => at.fake.sentAgentTexts.filter(({ tabId }) => tabId === crew.mates.agentOf(group)?.tabId).map(({ text }) => text);
    expect([...textsOf("g-quiz"), ...textsOf("g-shop")]).toEqual([]);
    for (const group of ["g-quiz", "g-shop"]) await crew.mates.send(group, "What is new?");
    await expect.poll(() => textsOf("g-quiz")[0]).toContain("New work there is not yours any more.");
    await expect.poll(() => textsOf("g-shop")[0]).toContain("New work there is yours.");
  });

  it("is no move inside one top-level group", async () => {
    const at = await world();
    const crew = running(at);
    await crew.groups.follow();
    putTask(at, taskRecord({ groupId: "g-quiz", startedBy: { tabId: CALLER.tabId, sessionId: "s-1" } }));
    at.fake.updateProject("quizlab", { group: "g-ios" });
    await crew.groups.follow();
    expect(await textsTo(at, crew, CALLER.tabId)).toEqual([]);
    expect(await keysOf(crew, "g-quiz")).toEqual(["QUIZ-1"]);
  });
});

it("gives a task whose record names no group to its project's group", async () => {
  const at = await world();
  const crew = running(at);
  await crew.groups.follow();
  putTask(at, taskRecord());
  expect(await keysOf(crew, "g-quiz")).toEqual(["QUIZ-1"]);
});

describe("the access of a project", () => {
  const accessOf = async (crew: Running, request: object): Promise<unknown[]> => {
    const answer = await crew.call<GroupAccessAnswer>("groups.access", request);
    return answer.status === "ok" ? answer.projects.map(({ id, access, worksIn }) => [id, access, worksIn]) : [answer.status];
  };

  it("is open with git and read-only without, until the Owner sets it", async () => {
    const at = await world();
    const crew = running(at);
    expect(await accessOf(crew, { groupId: "g-quiz" })).toEqual([["quizlab", "open", "worktree"]]);
    await crew.call("groups.setAccess", { projectId: "quizlab", access: "read-only" });
    expect(await accessOf(crew, { projectId: "quizlab" })).toEqual([["quizlab", "read-only", "worktree"]]);
    await crew.call("groups.setAccess", { projectId: "quizlab", access: "open" });
    at.fails.repo = "It is in no git repository.";
    // Open with git says nothing of the folder without it.
    expect(await accessOf(crew, { projectId: "quizlab" })).toEqual([["quizlab", "read-only", "folder"]]);
    await crew.call("groups.setAccess", { projectId: "quizlab", access: "open" });
    expect(await accessOf(crew, { projectId: "quizlab" })).toEqual([["quizlab", "open", "folder"]]);
    expect(await accessOf(crew, { projectId: "bakery" })).toEqual([["bakery", "read-only", "folder"]]);
    expect(await accessOf(crew, { groupId: "g-ios" })).toEqual(["missing"]);
  });

  it("is not opened by a file nobody can read", async () => {
    const at = await world();
    mkdirSync(join(at.workspace, "Apps/pomade-crew/access"), { recursive: true });
    writeFileSync(join(at.workspace, "Apps/pomade-crew/access/project-quizlab.json"), "{ open");
    expect(await accessOf(running(at), { projectId: "quizlab" })).toEqual([["quizlab", "read-only", "worktree"]]);
  });

  it("is set by Crew alone, and never to another word", async () => {
    const crew = running(await world());
    await expect(crew.call("groups.setAccess", { projectId: "quizlab", access: "open" }, "pomade-git")).rejects.toMatchObject({ code: "capability-denied" });
    await expect(crew.call("groups.writeDocument", { groupId: "g-quiz", text: "", version: null }, "pomade-git")).rejects.toMatchObject({ code: "capability-denied" });
    await expect(crew.call("groups.setAccess", { projectId: "quizlab", access: "all" })).rejects.toMatchObject({ code: "invalid-params" });
    await expect(crew.call("groups.list", {}, "pomade-git")).resolves.toMatchObject({ groups: [{ id: "g-quiz" }, { id: "g-shop" }] });
  });
});

describe("a group's document", () => {
  it("is made on demand, and a crewmate of the group is given it from then on", async () => {
    const at = await world();
    const crew = running(at);
    const read = (make?: boolean): Promise<DocumentAnswer> => crew.call("groups.document", { groupId: "g-quiz", ...(make ? { make } : {}) });
    const briefOf = async (key: string): Promise<string> => {
      const { folder } = await crew.call<{ folder: string }>("tasks.read", { task: key });
      return readFileSync(join(folder, "brief.md"), "utf8");
    };
    expect(await read()).toMatchObject({ status: "ok", text: null, version: null });
    await crew.call("tasks.start", START);
    expect(await briefOf("QUIZ-1")).not.toContain("GROUP.md");
    const made = await read(true);
    expect(made).toMatchObject({ status: "ok", path: "Apps/pomade-crew/groups/g-quiz/GROUP.md" });
    expect(made.status === "ok" && made.text).toMatch(/^# Quiz\n[\s\S]*- QuizLab \(`quizlab`\)/);
    expect(await read(true)).toEqual(made);
    await crew.call("tasks.start", START);
    expect(await briefOf("QUIZ-2")).toContain(join(at.workspace, "Apps/pomade-crew/groups/g-quiz/GROUP.md"));
  });

  it("is not written over a text the writer has not read", async () => {
    const at = await world();
    const crew = running(at);
    const write = (text: string, version: string | null): Promise<DocumentAnswer> => crew.call("groups.writeDocument", { groupId: "g-quiz", text, version });
    const first = await write("# Ours\n", null);
    expect(first).toMatchObject({ status: "ok", text: "# Ours\n" });
    writeFileSync(join(at.workspace, "Apps/pomade-crew/groups/g-quiz/GROUP.md"), "# Theirs\n");
    const refused = await write("# Ours again\n", first.status === "ok" ? first.version : null);
    expect(refused).toMatchObject({ status: "changed", text: "# Theirs\n" });
    expect(await write("# Both\n", refused.status === "changed" ? refused.version : null)).toMatchObject({ status: "ok", text: "# Both\n" });
    expect(await crew.call("groups.document", { groupId: "g-ios" })).toEqual({ status: "missing" });
  });

  it("stays the group's when the group is renamed", async () => {
    const at = await world();
    groupDocuments(at.workspace).write("g-quiz", "# Ours\n", null);
    const renamed = await taskWorld({ groups: [{ id: "g-quiz", name: "Games" }], projects: PROJECTS.slice(0, 1) });
    const answer = await running({ ...renamed, workspace: at.workspace }).call<DocumentAnswer>("groups.document", { groupId: "g-quiz" });
    expect(answer).toMatchObject({ status: "ok", text: "# Ours\n" });
  });
});

describe("the number on the Group Leader's row", () => {
  type Counted = { at: TaskWorld; crew: Running; counts: GroupRowCounts; said: string[]; put: (id: string) => Promise<void> };
  /** One task in the Quiz group, whose crewmate puts up cards. */
  async function counted(): Promise<Counted> {
    const at = await world();
    const crew = running(at);
    await crew.groups.follow();
    await crew.call("tasks.start", START);
    const { crewmate } = (await crew.call<{ task: { crewmate: { tabId: string } } }>("tasks.read", { task: "QUIZ-1" })).task;
    const said: string[] = [];
    const counts = groupRowCounts({ host: () => at.host, openCards: () => crew.cards.index.list({ state: "open" }).cards, groupOf: crew.cardTasks.groupOf, say: (words) => said.push(words) });
    const put = async (id: string): Promise<void> => void (await crew.call("cards.emit", { caller: { tabId: crewmate.tabId, projectId: "quizlab" }, params: { title: `Which ${id}?`, id, body: "<p>Round or square.</p>" } }));
    return { at, crew, counts, said, put };
  }

  it("is how many of the group's cards wait, and none is shown for none", async () => {
    const { at, crew, counts, put } = await counted();
    await counts.setAll();
    expect(at.fake.groupRowCounts).toEqual({});
    await put("clock");
    await put("sound");
    // An agent of no task put this one up.
    await crew.call("cards.emit", { caller: CALLER, params: { title: "Flour is low", id: "flour", body: "<p>One bag.</p>" } });
    await counts.follow();
    expect(at.fake.groupRowCounts).toEqual({ "g-quiz": 2 });
    const waiting = (await crew.call<CardList>("cards.list", { groupId: "g-quiz", state: "open" })).cards.flatMap((card) => (card.status === "ok" && card.taskId !== null ? [card.cardId] : []));
    for (const cardId of waiting) {
      expect(await crew.call("cards.answer", { projectId: "quizlab", cardId, revision: 1, button: "note-done" })).toMatchObject({ status: "answered" });
    }
    await counts.follow();
    expect(at.fake.groupRowCounts).toEqual({});
  });

  it("is set anew when Pomade may have lost it, and else only when it changed", async () => {
    const { at, counts, put } = await counted();
    await put("clock");
    const set = vi.spyOn(at.host.groupRow, "setCount");
    await counts.follow();
    await counts.follow();
    expect(set.mock.calls).toEqual([[{ groupId: "g-quiz", count: 1 }]]);
    // A number the crew's other way of working left goes too, so a group with nothing to count is set as well.
    await at.host.groupRow.setCount({ groupId: "g-shop", count: 3 });
    set.mockClear();
    await counts.setAll();
    expect(set.mock.calls).toEqual([[{ groupId: "g-quiz", count: 1 }], [{ groupId: "g-shop", count: 0 }]]);
    expect(at.fake.groupRowCounts).toEqual({ "g-quiz": 1 });
  });

  it("tries again after a failure, and says nothing of a Pomade that has no such row", async () => {
    const { at, counts, said, put } = await counted();
    await put("clock");
    const set = vi.spyOn(at.host.groupRow, "setCount").mockRejectedValueOnce(new HostError("unknown-method", "no such method"));
    await counts.follow();
    expect(said).toEqual([]);
    set.mockRejectedValueOnce(new HostError("io-error", "busy"));
    await counts.setAll();
    expect(said).toEqual([expect.stringContaining("was not set")]);
    await counts.follow();
    expect(at.fake.groupRowCounts).toEqual({ "g-quiz": 1 });
  });

  it("goes with the cards when an open task's project moves to another group", async () => {
    const rows = [{ status: "ok", taskId: "t-1", owner: { kind: "project", id: "quizlab" }, state: "open" }] as unknown as CardList["cards"];
    const { at } = await counted();
    let group = "g-quiz";
    const counts = groupRowCounts({ host: () => at.host, openCards: () => rows, groupOf: () => group, say: () => {} });
    await counts.follow();
    expect(at.fake.groupRowCounts).toEqual({ "g-quiz": 1 });
    group = "g-shop";
    await counts.setAll();
    expect(at.fake.groupRowCounts).toEqual({ "g-shop": 1 });
  });
});
