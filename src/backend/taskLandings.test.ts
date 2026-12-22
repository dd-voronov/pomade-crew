// A crewmate's cards and what a press on them does, through the backend's API: git and Pomade are the tests' own,
// everything between them is what the backend runs.

import { readdirSync } from "node:fs";
import { join } from "node:path";

import type { EmitCardParams } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { APP_ID } from "../app.ts";
import type { EmitAnswer, ReadAnswer } from "../cards/api.ts";
import type { TaskEvent } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { cardService } from "./cardService.ts";
import type { CrewPartsOptions } from "./crewParts.ts";
import type { Git } from "./git.ts";
import type { PullRequests } from "./pullRequests.ts";
import { putOffs } from "./putOffs.ts";
import { taskService } from "./taskService.ts";
import { CALLER, type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const RISK = Object.fromEntries(["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [name, { level: "low", why: "One label." }]));
const MERGE = {
  title: "Merge the quiz timer",
  id: "timer",
  body: "<h3>Why</h3><p>Players asked for a clock.</p><h3>What changed</h3><p>A question closes after 30 seconds.</p><h3>Before</h3><p>It never closed.</p><h3>After</h3><p data-inf-no-picture>Only a log line changed.</p>",
  actions: [{ id: "merge", effect: { kind: "merge", after: "close" } }],
  risk: RISK,
  required_actions: [],
} as unknown as EmitCardParams;
const GO_ON = { ...MERGE, actions: [{ id: "merge", effect: { kind: "merge", after: "continue" } }] } as unknown as EmitCardParams;

/** The backend's time. */
const clock = { now: NOW };
beforeEach(() => void (clock.now = NOW));

type Running = Crew & { call: (method: string, request: object, from?: string) => Promise<JsonValue> };

/** The backend over a world, as a start of it makes it. */
function backend(world: TaskWorld, over: Partial<CrewPartsOptions> = {}): Running {
  const now = (): number => clock.now;
  const crew = crewOf(world, now, over);
  const agentTabs = (): TaskWorld["host"]["agentTabs"] => world.host.agentTabs;
  const handlers = {
    ...cardService({ store: crew.cards, workspace: world.workspace, agentTabs, delivery: { deliverAnswer: () => {}, of: () => null }, tasks: crew.cardTasks, changed: () => {}, say: () => {}, now }),
    ...taskService({ ...world, ...crew, agentTabs, now }),
  };
  return {
    ...crew,
    call: async (method, request, from = APP_ID) => {
      const handler = handlers[method];
      if (!handler) throw new Error(method);
      return handler(request as JsonValue, { from });
    },
  };
}

type Mate = TaskWorld & {
  run: Running;
  folder: string;
  branch: string;
  worktree: string;
  tabId: string;
  mate: { tabId: string; projectId: string };
  task: () => TaskRecord;
  history: () => TaskEvent[];
  outcomes: () => TaskEvent[];
  emit: (params?: EmitCardParams, on?: Running) => Promise<EmitAnswer>;
  card: (id: string, on?: Running) => Promise<Extract<ReadAnswer, { status: "ok" }>>;
  press: (cardId: string, button: string, revision?: number, on?: Running) => Promise<JsonValue>;
  /** The crewmate's turn is over. */
  rest: () => void;
};

/** The task QUIZ-1, started by the agent in `tab-1`, with one commit on its branch and its crewmate's turn over. */
async function mate(over: Partial<CrewPartsOptions> = {}): Promise<Mate> {
  const world = await taskWorld({ sessions: [{ agentId: "claude", sessionId: "c-1" }] });
  const run = backend(world, over);
  await run.call("tasks.start", { caller: CALLER, params: { title: "Add a timer", goal: "A question closes after 30 seconds.", user_words: "Give them a clock!" } });
  const [row] = world.index.named("QUIZ-1");
  const folder = row?.path.split("/").slice(0, -1).join("/") ?? "";
  const task = (): TaskRecord => {
    const read = world.files.read(folder);
    if (read.status !== "ok") throw new Error(read.status);
    return read.task;
  };
  const { branch = "", worktreeDir = "", crewmate } = task();
  const tabId = crewmate?.tabId ?? "";
  const caller = { tabId, projectId: "quizlab" };
  world.fake.updateAgentTab(tabId, { state: "idle", sessionId: "c-1", cwd: join(world.workspace, worktreeDir) });
  run.crewmates.followAll(await world.host.agentTabs.list());
  world.commit(branch, "1111111");
  return {
    ...world,
    run,
    folder,
    branch,
    worktree: join(world.workspace, worktreeDir),
    tabId,
    mate: caller,
    task,
    history: () => world.files.history(folder),
    outcomes: () => world.files.history(folder).filter(({ kind }) => ["landed", "discarded", "closed"].includes(kind)),
    emit: async (params = MERGE, on = run) => (await on.call("cards.emit", { caller, cwd: world.workspace, params })) as EmitAnswer,
    card: async (cardId, on = run) => {
      const read = (await on.call("cards.read", { cardId, projectId: "quizlab" })) as ReadAnswer;
      if (read.status !== "ok") throw new Error(JSON.stringify(read));
      return read;
    },
    press: (cardId, button, revision = 1, on = run) => on.call("cards.answer", { projectId: "quizlab", cardId, revision, button, words: "Well done.", answers: [] }),
    rest: () => world.fake.updateAgentTab(tabId, { state: "idle" }),
  };
}

async function shown(made: Mate, params?: EmitCardParams): Promise<string> {
  const answer = await made.emit(params);
  if (answer.status !== "shown") throw new Error(JSON.stringify(answer));
  return answer.cardId;
}

describe("a crewmate's card", () => {
  it("belongs to its task, and is the crewmate's own after its session has moved", async () => {
    const made = await mate();
    const cardId = await shown(made);
    expect(cardId).toBe(`card-${made.task().id}-timer`);
    const { saved } = await made.card(cardId);
    expect(saved).toMatchObject({ owner: { kind: "project", id: "quizlab" }, card: { taskId: made.task().id, meta: "QUIZ-1 Add a timer" } });
    expect(saved.card.actions.map(({ id, label }) => [id, label])).toEqual([
      ["discard", "Discard"],
      ["merge", expect.any(String)],
    ]);
    made.fake.updateAgentTab(made.tabId, { sessionId: "c-2" }, "clear");
    const tab = (await made.host.agentTabs.list()).find(({ tabId }) => tabId === made.tabId);
    if (!tab) throw new Error("no tab");
    made.run.crewmates.tabChanged({ tab, session: { cause: "clear" } as never });
    expect(await made.emit({ ...MERGE, title: "Merge the timer now" })).toMatchObject({ status: "shown", cardId, revision: 2 });
  });

  it("keeps the version it shows, with the message of the merge", async () => {
    const made = await mate();
    const cardId = await shown(made);
    expect(made.task().offers).toEqual([{ cardId, head: "1111111", after: "close", subject: "Add the quiz timer", body: "" }]);
    expect(await made.emit({ ...MERGE, squash: { subject: "Close a question on time", body: "Closes QUIZ-1" } } as EmitCardParams)).toMatchObject({ status: "shown" });
    expect(made.task().offers).toMatchObject([{ subject: "Close a question on time", body: "Closes QUIZ-1" }]);
  });

  it.each([
    ["has changes in no commit", (made: Mate) => made.dirty.set(made.worktree, 2), "2 files in your worktree have changes that are not committed"],
    ["has nothing to merge", (made: Mate) => made.landed.push({ branch: made.branch, tip: "1111111", message: "", commit: "a" }), "has no commit that main does not have"],
  ])("cannot offer a merge when its branch %s", async (_what, change, words) => {
    const made = await mate();
    change(made);
    expect(await made.emit()).toEqual({ status: "refused", refusal: expect.stringContaining(words) });
    expect(made.run.cards.index.list({}).count).toBe(0);
  });

  it("cannot offer a merge that closes a task which waits on another, but can offer one after which it goes on", async () => {
    const made = await mate();
    putTask(made, taskRecord({ id: "00000002", key: "QUIZ-2", seq: 2, title: "Play a sound", crewmate: { agentId: "claude", tabId: "tab-9" } }));
    made.files.put({ ...made.task(), waitsOn: ["00000002"] });
    expect(await made.emit()).toMatchObject({ status: "refused", refusal: expect.stringContaining("QUIZ-2") });
    expect(await made.emit(GO_ON)).toMatchObject({ status: "shown" });
  });

  it("is what an agent of no task cannot revise, close or write under", async () => {
    const made = await mate();
    const cardId = await shown(made);
    const params = { card_id: cardId, text: "Hello" };
    expect(await made.run.call("cards.emit", { caller: CALLER, cwd: made.workspace, params: { ...MERGE, id: cardId } })).toMatchObject({ status: "refused", refusal: expect.stringContaining("a card is its author's alone") });
    expect(await made.run.call("cards.reply", { caller: CALLER, params })).toMatchObject({ status: "refused", text: expect.stringContaining("a card is its author's alone") });
    expect(await made.run.call("cards.close", { caller: CALLER, params: { card_id: cardId } })).toMatchObject({ status: "refused" });
    expect((await made.card(cardId)).saved).toMatchObject({ state: "open", revision: 1 });
  });
});

describe("Merge", () => {
  it("ends the crewmate, puts one commit on main, takes the branch away and closes the task", async () => {
    const made = await mate();
    const cardId = await shown(made);
    expect(await made.press(cardId, "merge")).toMatchObject({ status: "answered" });
    await made.run.landings.settled();
    expect(made.fake.closedAgentTabs).toEqual([made.tabId]);
    expect(made.landed).toEqual([{ branch: made.branch, tip: "1111111", message: "Add the quiz timer", commit: expect.any(String) }]);
    expect(made.branches).toEqual(["main"]);
    expect(made.task()).toMatchObject({ status: "done", closedAt: NOW });
    expect(made.task()).not.toHaveProperty("offers");
    expect(made.outcomes()).toEqual([{ at: NOW, kind: "landed", cardId, revision: 1, words: "Well done.", head: "1111111", commit: made.landed[0]?.commit, subject: "Add the quiz timer" }]);
    expect((await made.card(cardId)).landing).toEqual({ status: "done", kind: "merge", at: NOW, commit: made.landed[0]?.commit });
    expect(readdirSync(join(made.state, "landings"), { recursive: true }).filter((name) => String(name).endsWith(".json"))).toEqual([]);
  });

  it("tells the agent that started the crewmate nothing, neither of the merge nor of a quiet crewmate", async () => {
    const made = await mate();
    const cardId = await shown(made);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    clock.now += 86_400_000;
    await made.run.turns.look();
    // Neither sent nor on its way.
    expect([made.run.news.of(made.folder), made.run.messages.of(made.folder)]).toEqual([null, null]);
    expect(made.fake.sentAgentTexts).toEqual([]);
    expect(made.fake.openedAgentTabs).toHaveLength(1);
  });

  it("makes one landing of two presses, and of a press on another card meanwhile", async () => {
    const made = await mate();
    const [first, second] = [await shown(made), await shown(made, { ...MERGE, id: "again" })];
    const pressed = await Promise.all([made.press(first, "merge"), made.press(first, "merge"), made.press(second, "merge")]);
    await made.run.landings.settled();
    expect(pressed.filter((each) => (each as { status: string }).status === "answered")).toHaveLength(1);
    expect(made.landed).toHaveLength(1);
    expect(made.outcomes()).toHaveLength(1);
    // The other card has no task to act on any more.
    expect((await made.card(second)).saved).toMatchObject({ state: "withdrawn", withdrawn: { reason: "Its task is closed." } });
  });

  it("lands only the version the card showed: with a newer commit it refuses, holds the Merge and tells the crewmate", async () => {
    const made = await mate();
    const cardId = await shown(made);
    made.commit(made.branch, "2222222", "Say how much is left");
    expect(await made.press(cardId, "merge")).toMatchObject({ status: "refused", reason: expect.any(String) });
    expect(made.landed).toEqual([]);
    expect(made.fake.closedAgentTabs).toEqual([]);
    const { saved } = await made.card(cardId);
    expect(saved).toMatchObject({ state: "open", revision: 2 });
    expect(saved.card.actions.map(({ id }) => id)).toEqual(["discard"]);
    await vi.waitFor(() => expect(made.fake.sentAgentTexts).toMatchObject([{ tabId: made.tabId, text: expect.stringContaining(`the id ${cardId}`) }]));
    // Shown again, it is for the new version.
    expect(await made.emit()).toMatchObject({ status: "shown", revision: 3 });
    await made.press(cardId, "merge", 3);
    await made.run.landings.settled();
    expect(made.landed).toMatchObject([{ tip: "2222222" }]);
  });

  it("looks at the version again right before the merge, and leaves main as it was", async () => {
    const world: { made?: Mate } = {};
    const made = (world.made = await mate({
      beforeMerge: () => {
        world.made?.commit(world.made.branch, "2222222", "One more thing");
        return Promise.resolve({ ok: true });
      },
    }));
    const cardId = await shown(made);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.landed).toEqual([]);
    expect(made.asked.filter((each) => each.startsWith("merge"))).toEqual([]);
    expect((await made.card(cardId)).saved).toMatchObject({ state: "open" });
    expect(made.task().status).toBe("active");
  });

  it("does not merge over changes in no commit, and gives Merge back when they are gone", async () => {
    const made = await mate();
    const cardId = await shown(made);
    made.dirty.set(made.worktree, 1);
    await made.run.mergeCards.follow(made.folder);
    const held = (await made.card(cardId)).saved;
    expect(held.card.actions.map(({ id }) => id)).toEqual(["discard"]);
    expect(held.card.body).toContain("changes that are not committed");
    made.dirty.clear();
    await made.run.mergeCards.follow(made.folder);
    const back = (await made.card(cardId)).saved;
    expect(back.card.actions.map(({ id }) => id)).toEqual(["discard", "merge"]);
    expect(back.card.body).not.toContain("changes that are not committed");
    expect(made.task().offers).toEqual([expect.not.objectContaining({ held: expect.anything() })]);
  });

  it("is not looked after on a card the Owner has declined", async () => {
    const made = await mate();
    const cardId = await shown(made);
    made.run.cards.files.answer({ owner: { kind: "project", id: "quizlab" }, cardId }, { button: "discard", revision: 1, at: NOW });
    made.commit(made.branch, "2222222", "One more thing");
    await made.run.mergeCards.follow(made.folder);
    expect(made.task()).not.toHaveProperty("offers");
    expect(made.fake.sentAgentTexts).toEqual([]);
  });

  it("that fails puts the card up again and brings the crewmate back with the reason, in its tab from then on", async () => {
    const made = await mate();
    const cardId = await shown(made);
    made.fails.merge = { ok: false, why: "conflict", reason: "conflict", files: ["src/quiz.ts"] };
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.landed).toEqual([]);
    expect(made.branches).toContain(made.branch);
    const { saved, thread } = await made.card(cardId);
    expect(saved).toMatchObject({ state: "open", revision: 2 });
    expect(thread.at(-1)).toMatchObject({ who: "host", text: "Nothing was changed. The branch and main changed the same lines of src/quiz.ts." });
    expect(made.task()).toMatchObject({ status: "active" });
    expect(made.outcomes()).toEqual([]);

    const back = (await made.host.agentTabs.list()).find(({ sessionId }) => sessionId === "c-1");
    expect(back).toBeDefined();
    expect(back?.tabId).not.toBe(made.tabId);
    const tabId = back?.tabId ?? "";
    made.fake.updateAgentTab(tabId, { state: "idle" });
    made.run.crewmates.followAll(await made.host.agentTabs.list());
    made.run.messages.tryAll();
    made.run.news.tryAll();
    await vi.waitFor(() => {
      const texts = made.fake.sentAgentTexts;
      expect(texts.filter((each) => each.tabId === tabId)).toMatchObject([{ text: expect.stringContaining("src/quiz.ts") }]);
      expect(texts.filter((each) => each.tabId === "tab-1")).toMatchObject([{ text: expect.stringContaining("Its card is open again") }]);
    });
    expect(made.task().crewmate).toMatchObject({ tabId, sessionId: "c-1" });

    // The same card lands once nothing stands in the way.
    delete made.fails.merge;
    expect(await made.press(cardId, "merge", 2)).toMatchObject({ status: "answered" });
    await made.run.landings.settled();
    expect(made.landed).toHaveLength(1);
  });

  it.each([
    ["is on a turn", (made: Mate) => made.fake.updateAgentTab(made.tabId, { state: "working" }), "still working"],
    ["waits for the Owner", (made: Mate) => made.fake.updateAgentTab(made.tabId, { state: "needs-you" }), "waits for you in its terminal"],
    ["has unsent text of the Owner's in its input box", (made: Mate) => made.fake.setAgentDraft(made.tabId, true), "text you have not sent"],
  ])("waits while the crewmate %s, says so on the card, and goes on after it", async (_what, hold, words) => {
    const made = await mate();
    const cardId = await shown(made);
    hold(made);
    expect(await made.press(cardId, "merge")).toMatchObject({ status: "answered" });
    await made.run.landings.settled();
    expect((await made.card(cardId)).landing).toEqual({ status: "waiting", kind: "merge", reason: expect.stringContaining(words) });
    expect(made.fake.closedAgentTabs).toEqual([]);
    expect(made.landed).toEqual([]);
    made.fake.setAgentDraft(made.tabId, false);
    made.rest();
    made.run.landings.tryAll();
    await made.run.landings.settled();
    expect(made.landed).toHaveLength(1);
  });

  it("names a tab Crew did not open for the Owner to close", async () => {
    const made = await mate();
    const cardId = await shown(made);
    // The Owner took the session into the tab they opened.
    made.fake.closeAgentTab(made.tabId);
    made.fake.updateAgentTab("tab-1", { sessionId: "c-1" });
    made.run.crewmates.followAll(await made.host.agentTabs.list());
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect((await made.card(cardId)).landing).toMatchObject({ status: "waiting", reason: expect.stringContaining("“First mate”") });
    expect((await made.host.agentTabs.list()).map(({ tabId }) => tabId)).toContain("tab-1");
  });

  it("waits while an agent works in the project's own folder", async () => {
    const made = await mate();
    const cardId = await shown(made);
    made.fails.merge = { ok: false, why: "agents", reason: "an agent works there", files: [] };
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect((await made.card(cardId)).landing).toMatchObject({ status: "waiting", reason: expect.stringContaining("An agent is at work") });
    delete made.fails.merge;
    made.run.landings.tryAll();
    await made.run.landings.settled();
    expect(made.task().status).toBe("done");
  });

  it("after which the task goes on makes the branch again and brings the crewmate back", async () => {
    const made = await mate();
    const cardId = await shown(made, GO_ON);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.landed).toHaveLength(1);
    expect(made.branches).toContain(made.branch);
    expect(made.task()).toMatchObject({ status: "active" });
    expect((await made.host.agentTabs.list()).map(({ sessionId }) => sessionId)).toContain("c-1");
    expect((await made.card(cardId)).saved.state).toBe("answered");
  });

  it("wakes the crewmates whose tasks waited on this one", async () => {
    const made = await mate();
    putTask(made, taskRecord({ id: "00000002", key: "QUIZ-2", seq: 2, title: "Play a sound", crewmate: { agentId: "claude", tabId: "tab-1", sessionId: "s-1" }, waitsOn: [made.task().id] }));
    const cardId = await shown(made);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    await vi.waitFor(() => expect(made.fake.sentAgentTexts).toMatchObject([{ tabId: "tab-1", text: expect.stringContaining("QUIZ-1") }]));
  });

  it("raises a card put off until the task closes", async () => {
    const made = await mate();
    const landing = await shown(made);
    const actions = [
      { id: "buy", label: "Buy a clock", default: true },
      { id: "later", label: "After the timer", until: { kind: "close", task: "QUIZ-1" } },
    ];
    const other = (await made.run.call("cards.emit", { caller: CALLER, cwd: made.workspace, params: { title: "Buy a clock?", id: "clock", body: "<p>One costs 9.</p>", actions } })) as Extract<EmitAnswer, { status: "shown" }>;
    expect(other.status).toBe("shown");
    await made.press(other.cardId, "later");
    const coming = putOffs({ store: made.run.cards, taskClosed: made.run.taskClosed, changed: () => {}, say: () => {} });
    coming.follow();
    expect((await made.card(other.cardId)).saved.state).toBe("answered");
    await made.press(landing, "merge");
    await made.run.landings.settled();
    coming.follow();
    expect((await made.card(other.cardId)).saved.state).toBe("open");
    coming.stop();
  });
});

describe("Discard", () => {
  it("ends the crewmate, drops the branch and its worktree, and tells the agent that started it", async () => {
    const made = await mate();
    const cardId = await shown(made);
    await made.press(cardId, "discard");
    await made.run.landings.settled();
    expect(made.asked).toContain(`discard ${made.branch}`);
    expect(made.branches).toEqual(["main"]);
    expect(made.landed).toEqual([]);
    expect(made.task()).toMatchObject({ status: "dropped" });
    expect(made.outcomes()).toMatchObject([{ kind: "discarded", tip: "1111111" }]);
    await vi.waitFor(() => expect(made.fake.sentAgentTexts).toMatchObject([{ tabId: "tab-1" }]));
  });

  it("drops no changes that are in no commit", async () => {
    const made = await mate();
    const cardId = await shown(made);
    made.dirty.set(made.worktree, 1);
    await made.press(cardId, "discard");
    await made.run.landings.settled();
    expect(made.branches).toContain(made.branch);
    expect((await made.card(cardId)).saved.state).toBe("open");
  });
});

describe("a stop of the backend", () => {
  /** Every call of git a press makes, one stop before and one after each. */
  async function callsOf(card: EmitCardParams, button: string): Promise<string[]> {
    const made = await mate();
    const cardId = await shown(made, card);
    const calls: string[] = [];
    watched(made, (name) => void calls.push(name));
    await made.press(cardId, button);
    await made.run.landings.settled();
    return calls;
  }

  /** Has `heard` told of every call of git; it may stop the backend there. */
  function watched({ git }: Mate, heard: (name: string, when: "before" | "after") => void): () => void {
    const own = { ...git };
    for (const name of ["version", "uncommitted", "merge", "remove", "discard", "worktree"] as const) {
      git[name] = (async (...args: never[]) => {
        heard(name, "before");
        const made = await (own[name] as (...given: never[]) => Promise<unknown>)(...args);
        heard(name, "after");
        return made;
      }) as Git[typeof name] as never;
    }
    return () => Object.assign(git, own);
  }

  it.each([
    ["Merge", MERGE, "merge"],
    ["Merge after which the task goes on", GO_ON, "merge"],
    ["Discard", MERGE, "discard"],
  ])("anywhere in %s ends as if there had been none", async (_what, card, button) => {
    const calls = await callsOf(card, button);
    expect(calls.length).toBeGreaterThan(4);
    for (let stopAt = 1; stopAt <= calls.length; stopAt += 1) {
      const made = await mate();
      const cardId = await shown(made, card);
      let count = 0;
      let stopped = (): void => {};
      const stop = new Promise<void>((done) => (stopped = done));
      const unwatch = watched(made, () => {
        count += 1;
        if (count !== stopAt) return;
        made.run.stop();
        stopped();
      });
      await made.press(cardId, button);
      await stop;
      // The call that was on its way ends, and nothing follows it.
      await new Promise((done) => setTimeout(done, 5));
      unwatch();
      made.run.cards.index.close = () => {};
      const again = backend(made);
      again.landings.tryAll();
      await again.landings.settled();
      const where = `stopped at call ${stopAt} of ${calls.length}, ${calls[stopAt - 1] ?? ""}`;
      expect(made.landed, where).toHaveLength(button === "merge" ? 1 : 0);
      expect(made.outcomes(), where).toHaveLength(1);
      expect(made.task().status, where).toBe(button === "discard" ? "dropped" : card === GO_ON ? "active" : "done");
      expect(made.branches.includes(made.branch), where).toBe(card === GO_ON);
      expect((await made.card(cardId, again)).landing, where).toMatchObject({ status: "done" });
      again.stop();
    }
  });
});

describe("the steps of their own around a merge", () => {
  it("before the card: Crew's commit becomes the version the card shows, with the files that were kept out", async () => {
    const world: { made?: Mate } = {};
    const leftOut = [{ path: "docs/plan.md", hash: "abc", original: "quizlab/private/plan.md", same: true, mode: "100644" }];
    const made = (world.made = await mate({
      beforeMergeCard: ({ head, branch }) => {
        world.made?.commit(branch, "3333333", "Keep the plan private", head);
        return Promise.resolve({ ok: true, head: "3333333", lookedAt: "3333333", leftOut });
      },
    }));
    const cardId = await shown(made);
    expect(made.task().offers).toMatchObject([{ cardId, head: "3333333", lookedAt: "3333333", leftOut }]);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.landed).toMatchObject([{ tip: "3333333" }]);
  });

  describe("the files that were kept out", () => {
    const PLAN = { path: "docs/plan.md", hash: "abc", original: "quizlab/private/plan.md", same: true, mode: "100644" };
    const IDEAS = { path: "docs/ideas.md", hash: "def", original: "Knowledge/ideas.md", same: false, mode: "100644" };
    const back = ({ path, hash }: typeof PLAN) => ({ path, hash });

    async function withLeftOut() {
      const asked: string[][] = [];
      const made = await mate({
        beforeMergeCard: ({ head }) => Promise.resolve({ ok: true, head, leftOut: [PLAN, IDEAS] }),
        beforeMerge: ({ putBack }) => {
          asked.push(putBack.map(({ path }) => path));
          return Promise.resolve({ ok: true });
        },
      });
      const cardId = await shown(made);
      const press = (button: string, putBack: unknown, revision = 1): Promise<JsonValue> => made.run.call("cards.answer", { projectId: "quizlab", cardId, revision, button, answers: [], putBack });
      const seen = async () => (await made.card(cardId)).leftOut.map((file) => [file.path, file.back]);
      return { made, cardId, asked, press, seen };
    }

    it("are named on the card from the project's folder, and the receipt has each original's full path", async () => {
      const { made, cardId } = await withLeftOut();
      expect((await made.card(cardId)).leftOut).toEqual([
        { path: "docs/plan.md", hash: "abc", original: "private/plan.md", same: true, back: false },
        { path: "docs/ideas.md", hash: "def", original: "Knowledge/ideas.md", same: false, back: false },
      ]);
      expect(await made.emit()).toMatchObject({ leftOut: { head: "1111111", files: [{ path: "docs/plan.md", original: join(made.workspace, "quizlab/private/plan.md") }, { path: "docs/ideas.md" }] } });
    });

    it("land when the Owner puts them back with Merge, and the card says so after it", async () => {
      const { made, asked, press, seen } = await withLeftOut();
      expect(await press("merge", [back(PLAN)])).toMatchObject({ status: "answered" });
      await made.run.landings.settled();
      expect(asked).toEqual([["docs/plan.md"]]);
      expect(made.task().putBack).toEqual([back(PLAN)]);
      expect(made.outcomes()).toMatchObject([{ kind: "landed", leftOut: [{ path: "docs/plan.md", back: true }, { path: "docs/ideas.md", back: false }] }]);
      expect(await seen()).toEqual([["docs/plan.md", true], ["docs/ideas.md", false]]);
    });

    it("can be left out again after a merge that failed", async () => {
      const { made, asked, press, seen } = await withLeftOut();
      made.fails.merge = { ok: false, why: "conflict", reason: "conflict", files: ["src/quiz.ts"] };
      await press("merge", [back(PLAN)]);
      await made.run.landings.settled();
      expect(await seen()).toEqual([["docs/plan.md", true], ["docs/ideas.md", false]]);
      delete made.fails.merge;
      await press("merge", [back(IDEAS)], 2);
      await made.run.landings.settled();
      expect(asked).toEqual([["docs/plan.md"], ["docs/ideas.md"]]);
      expect(made.task().putBack).toEqual([back(IDEAS)]);
    });

    it("are put back only by path and content as the card names them, only with Merge, and only by Crew's own screen", async () => {
      const { made, cardId, press } = await withLeftOut();
      for (const other of [{ path: "docs/plan.md", hash: "123" }, { path: "docs/other.md", hash: "abc" }]) {
        expect(await press("merge", [back(IDEAS), other])).toMatchObject({ status: "refused", reason: expect.stringContaining("no longer those the card showed") });
      }
      await expect(press("discard", [back(PLAN)])).rejects.toThrow("goes with the button that merges");
      await expect(press("merge", "docs/plan.md")).rejects.toThrow("not a list");
      await expect(press("merge", [{ path: "docs/plan.md" }])).rejects.toThrow("hash is missing");
      await expect(made.run.call("cards.answer", { projectId: "quizlab", cardId, revision: 1, button: "merge", putBack: [back(PLAN)] }, "bakery-app")).rejects.toThrow("Crew alone may call");
      // Nor has any call of an agent's a field for it.
      for (const field of ["putBack", "put_back"]) expect(await made.emit({ ...MERGE, [field]: [back(PLAN)] } as EmitCardParams)).toMatchObject({ status: "invalid" });
      expect((await made.card(cardId)).saved).toMatchObject({ state: "open", revision: 1 });
      expect(made.task()).not.toHaveProperty("putBack");
    });

    it("are named on no card that did not merge", async () => {
      const { made, press, seen } = await withLeftOut();
      await press("discard", undefined);
      await made.run.landings.settled();
      expect(await seen()).toEqual([]);
    });
  });

  it("before the card: a refusal shows no card, and gives the reason", async () => {
    const made = await mate({ beforeMergeCard: () => Promise.resolve({ ok: false, reason: "Crew could not look at the branch." }) });
    expect(await made.emit()).toEqual({ status: "refused", refusal: "Card refused: Crew could not look at the branch. Nothing was shown." });
    expect(made.task()).not.toHaveProperty("offers");
  });

  it.each([
    ["one commit on top of the version the card showed", "1111111", 1],
    ["no commit on another", "9999999", 0],
  ])("after the press: the merge takes %s", async (_what, parent, landings) => {
    const world: { made?: Mate } = {};
    const made = (world.made = await mate({
      beforeMerge: ({ branch }) => {
        world.made?.commit(branch, "4444444", "Put the plan back", parent);
        return Promise.resolve({ ok: true, added: "4444444" });
      },
    }));
    const cardId = await shown(made);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.landed).toHaveLength(landings);
    if (landings === 1) expect(made.outcomes()).toMatchObject([{ head: "4444444" }]);
    else expect((await made.card(cardId)).saved.state).toBe("open");
  });
});

describe("work that is delivered as a pull request", () => {
  const PULL = { number: 7, url: "https://github.com/nora/quizlab/pull/7" };

  /** GitHub as the test sets it: `asked` names what Crew did there. */
  const onGitHub = async (over: Partial<PullRequests> = {}): Promise<Mate & { did: string[] }> => {
    const did: string[] = [];
    const done = (what: string) => (): Promise<{ ok: true }> => {
      did.push(what);
      return Promise.resolve({ ok: true });
    };
    const pulls: PullRequests = {
      problem: () => Promise.resolve(undefined),
      publish: async ({ message }) => ({ ok: true, pullRequest: PULL, pushed: "9999999", message: await message("0000000") }),
      merge: ({ version, message }) => {
        did.push(`merge ${version} ${message}`);
        return Promise.resolve({ ok: true, commit: "5555555" });
      },
      leave: done("leave"),
      mayDrop: done("mayDrop"),
      drop: done("drop"),
      isSent: () => Promise.resolve(true),
      forget: () => done("forget")().then(() => undefined),
      renew: done("renew"),
      ...over,
    };
    const made = await mate({ pullRequests: pulls });
    made.files.put({ ...made.task(), delivery: "direct-pr" });
    return { ...made, did };
  };
  const MAINTAINED: Partial<PullRequests> = { publish: async ({ message }) => ({ ok: true, pullRequest: PULL, pushed: "9999999", message: await message(""), maintainer: "liam/quizlab" }) };

  it("has a card with the pull request, whose Merge lands it on GitHub and leaves nothing here", async () => {
    const made = await onGitHub();
    expect(await made.emit()).toMatchObject({ status: "shown", pullRequest: PULL });
    const cardId = made.task().offers?.[0]?.cardId ?? "";
    expect(made.task()).toMatchObject({ pullRequest: PULL, offers: [{ head: "1111111", pushed: "9999999" }] });
    const open = await made.card(cardId);
    expect(open.saved.card.actions.map(({ label }) => label)).toEqual(["Discard", "Merge the pull request"]);
    expect(open.saved.card.body).toContain(`<a href="${PULL.url}">Pull request #7</a>`);
    expect(open.pullRequest).toBe(7);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.did).toEqual(["merge 1111111 Add the quiz timer", "leave"]);
    expect(made.landed).toEqual([]);
    expect(made.branches).toEqual(["main"]);
    expect(made.task()).toMatchObject({ status: "done", pullRequest: PULL });
    expect((await made.card(cardId)).landing).toEqual({ status: "done", kind: "merge", at: NOW, commit: "5555555", pullRequest: 7 });
  });

  it("names the pull request once, however often the agent sends the line back", async () => {
    const made = await onGitHub();
    const cardId = await shown(made);
    const { body } = (await made.card(cardId)).saved.card;
    await shown(made, { ...MERGE, body });
    expect((await made.card(cardId)).saved.card.body.match(/Pull request #7/g)).toHaveLength(1);
  });

  it("takes no press while a card of the task is being made ready, and makes one ready at a time", async () => {
    let go = (): void => {};
    let isHeld = false;
    const made = await onGitHub({
      publish: async ({ message }) => {
        if (isHeld) await new Promise<void>((done) => (go = done));
        return { ok: true, pullRequest: PULL, pushed: "9999999", message: await message("") };
      },
    });
    const cardId = await shown(made);
    isHeld = true;
    const second = made.emit();
    await vi.waitFor(() => expect(made.run.mergeCards.isOffering(made.folder)).toBe(true));
    expect(await made.press(cardId, "merge")).toMatchObject({ status: "refused", reason: expect.stringContaining("Press again") });
    expect(await made.press(cardId, "discard")).toMatchObject({ status: "refused" });
    expect(await made.emit({ ...MERGE, id: "again" })).toMatchObject({ status: "refused", refusal: expect.stringContaining("still making a card") });
    await vi.waitFor(() => {
      go();
      expect(made.run.mergeCards.isOffering(made.folder)).toBe(false);
    });
    expect(await second).toMatchObject({ status: "shown", revision: 2 });
    expect(made.did).toEqual([]);
    expect(await made.press(cardId, "merge", 2)).toMatchObject({ status: "answered" });
  });

  it("keeps the pull request on the task when the card itself is refused, so that a Discard finds it", async () => {
    const made = await onGitHub();
    const { required_actions: _none, ...unready } = MERGE as unknown as Record<string, unknown>;
    expect(await made.emit(unready as unknown as EmitCardParams)).toMatchObject({ status: "refused" });
    expect(made.task().pullRequest).toEqual(PULL);
  });

  it("waits after the merge until the branch is off GitHub, and never merges twice", async () => {
    let away = true;
    const made = await onGitHub({ leave: () => Promise.resolve(away ? { ok: false, waits: true, reason: "GitHub could not be reached. Crew tries again." } : { ok: true }) });
    const cardId = await shown(made);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect((await made.card(cardId)).landing).toMatchObject({ status: "waiting", pullRequest: 7, reason: expect.stringContaining("could not be reached") });
    expect(made.branches).toContain(made.branch);
    away = false;
    made.run.landings.tryAll();
    await made.run.landings.settled();
    expect(made.did).toEqual(["merge 1111111 Add the quiz timer"]);
    expect(made.task().status).toBe("done");
  });

  it("goes on from GitHub's main after a merge that does not close the task", async () => {
    const made = await onGitHub();
    const cardId = await shown(made, GO_ON);
    await made.press(cardId, "merge");
    await made.run.landings.settled();
    expect(made.did.slice(1)).toEqual(["leave", "renew"]);
    expect(made.branches).toContain(made.branch);
    expect(made.task().status).toBe("active");
    expect(made.task()).not.toHaveProperty("pullRequest");
    expect((await made.card(cardId)).landing).toMatchObject({ commit: "5555555", pullRequest: 7 });
  });

  it.each([
    ["closes the pull request", undefined, "is closed"],
    ["says so when GitHub did not let it", true as const, "is still open on GitHub"],
  ])("Discard drops the branch and %s", async (_what, open, words) => {
    const made = await onGitHub({ drop: () => Promise.resolve({ ok: true, ...(open ? { open } : {}) }) });
    const cardId = await shown(made);
    await made.press(cardId, "discard");
    await made.run.landings.settled();
    expect(made.branches).toEqual(["main"]);
    expect(made.task().status).toBe("dropped");
    expect((await made.card(cardId)).landing).toEqual({ status: "done", kind: "discard", at: NOW, tip: "1111111", pullRequest: 7, ...(open ? { open } : {}) });
    await vi.waitFor(() => expect(made.fake.sentAgentTexts).toMatchObject([{ text: expect.stringContaining(`Pull request #7 ${words}`) }]));
  });

  it("Discard drops nothing when GitHub has merged the work", async () => {
    const made = await onGitHub({ mayDrop: () => Promise.resolve({ ok: false, waits: false, reason: "It is merged already." }) });
    const cardId = await shown(made);
    await made.press(cardId, "discard");
    await made.run.landings.settled();
    expect(made.branches).toContain(made.branch);
    expect((await made.card(cardId)).saved.state).toBe("open");
    expect(made.did).toEqual([]);
  });

  it("is a note for the maintainer where the account cannot merge; its Done closes the task and leaves the pull request", async () => {
    const made = await onGitHub(MAINTAINED);
    const answer = await made.emit();
    expect(answer).toMatchObject({ status: "shown", pullRequest: { ...PULL, maintainer: "liam/quizlab" } });
    const cardId = `card-${made.task().id}-timer`;
    const { card } = (await made.card(cardId)).saved;
    expect(card.actions).toEqual([]);
    expect(card.noteDone).toMatchObject({ closesTask: true });
    expect(card.body).toContain("its maintainer decides");
    expect(made.task()).not.toHaveProperty("offers");
    await made.press(cardId, "note-done");
    await made.run.landings.settled();
    expect(made.did).toEqual(["forget"]);
    expect(made.branches).toEqual(["main"]);
    expect(made.task().status).toBe("done");
    expect((await made.card(cardId)).landing).toEqual({ status: "done", kind: "close", at: NOW, pullRequest: 7 });
  });

  it("keeps the branch of such a task when it has work GitHub does not", async () => {
    const made = await onGitHub({ ...MAINTAINED, isSent: () => Promise.resolve(false) });
    await made.emit();
    await made.press(`card-${made.task().id}-timer`, "note-done");
    await made.run.landings.settled();
    expect(made.branches).toContain(made.branch);
    expect(made.outcomes()).toMatchObject([{ kind: "closed", branch: made.branch, pullRequest: 7 }]);
  });
});

describe("a note that is its task's answer", () => {
  const NOTE = { title: "The quiz has 12 screens", id: "answer", body: "<p>Twelve.</p>", answering: true };
  const asked = async (): Promise<Mate> => {
    const made = await mate();
    const task = made.task();
    made.files.put({ ...task, intent: { ...task.intent, constraints: [{ kind: "read-only" }] } });
    return made;
  };

  it("says that its Done closes the task, also after a revision that is still a note", async () => {
    const made = await asked();
    const cardId = await shown(made, NOTE);
    expect((await made.card(cardId)).saved.card.noteDone).toMatchObject({ closesTask: true });
    await shown(made, { title: "The quiz has 13 screens", id: "answer", body: "<p>Thirteen.</p>" });
    expect((await made.card(cardId)).saved).toMatchObject({ revision: 2, card: { noteDone: { closesTask: true } } });
  });

  it("closes nothing when the task is a change, or the note is no answer", async () => {
    const change = await mate();
    expect((await change.card(await shown(change, NOTE))).saved.card.noteDone?.closesTask).not.toBe(true);
    const made = await asked();
    expect((await made.card(await shown(made, { ...NOTE, answering: false }))).saved.card.noteDone?.closesTask).not.toBe(true);
  });

  it.each([
    ["takes the branch away when nothing is on it", true],
    ["keeps the branch when it has work that is not on main", false],
  ])("closes the task on Done, and %s", async (_what, empty) => {
    const made = await asked();
    if (empty) made.landed.push({ branch: made.branch, tip: "1111111", message: "", commit: "a" });
    const cardId = await shown(made, NOTE);
    await made.press(cardId, "note-done");
    await made.run.landings.settled();
    expect(made.task().status).toBe("done");
    expect(made.branches.includes(made.branch)).toBe(!empty);
    expect(made.outcomes()).toMatchObject([{ kind: "closed", ...(empty ? {} : { branch: made.branch }) }]);
  });
});

describe("the crewmate's verbs", () => {
  it("close takes its open card back, with the reason, once", async () => {
    const made = await mate();
    const cardId = await shown(made);
    const close = (params: object): Promise<JsonValue> => made.run.call("cards.close", { caller: made.mate, params });
    expect(await close({ card_id: "timer", reason: "The timer is not wanted." })).toMatchObject({ status: "answered", text: expect.stringContaining(`Closed card "Merge the quiz timer" (${cardId}).`) });
    expect((await made.card(cardId)).saved).toMatchObject({ state: "withdrawn", withdrawn: { reason: "The timer is not wanted." } });
    expect(made.task()).not.toHaveProperty("offers");
    expect(await close({ card_id: cardId })).toMatchObject({ status: "refused" });
    expect(await close({ card_id: "sound" })).toMatchObject({ status: "refused" });
    expect(await close({ card_id: "" })).toMatchObject({ status: "refused" });
    expect(await close({ id: cardId })).toMatchObject({ status: "invalid", text: expect.stringContaining("close refused") });
  });

  it("reply writes a line under its card, and one that answers the captain's message says so", async () => {
    const made = await mate();
    const cardId = await shown(made);
    const place = { owner: { kind: "project", id: "quizlab" }, cardId } as const;
    const reply = (params: object): Promise<JsonValue> => made.run.call("cards.reply", { caller: made.mate, params: { card_id: cardId, ...params } });
    made.run.cards.files.addMessage(place, { who: "captain", text: "How long is a question?", at: NOW });
    expect(await reply({ text: "I am looking.", interim: true })).toMatchObject({ status: "answered" });
    expect(await reply({ text: "30 seconds.", answers_message: 1 })).toMatchObject({ status: "answered" });
    expect((await made.card(cardId)).thread).toMatchObject([{ who: "captain" }, { who: "crewmate", text: "I am looking." }, { who: "crewmate", text: "30 seconds." }]);
    expect(await reply({ text: "It is.", answers_message: 2 })).toMatchObject({ status: "refused" });
    expect(await reply({ text: "  " })).toMatchObject({ status: "refused" });
    expect(await reply({ text: "a".repeat(4001) })).toMatchObject({ status: "refused" });
    expect(await reply({ card_id: "sound", text: "Hello" })).toMatchObject({ status: "refused" });
    expect((await made.card(cardId)).thread).toHaveLength(3);
  });

  it("revise-action finds no action of the crewmate's filed as a task of its own", async () => {
    const made = await mate();
    const params = { action: "QUIZ-3", source: "s", action_id: "a", expected_generation: 0, patch: { title: "Buy it" }, reason: "It said rent.", operation_id: "o", same_action: true };
    expect(await made.run.call("cards.reviseAction", { caller: made.mate, params })).toMatchObject({ status: "refused", text: expect.stringContaining("QUIZ-3") });
  });
});

describe("stop", () => {
  it("ends an idle crewmate, keeps the task and its branch, and nobody hears of a quiet crewmate", async () => {
    const made = await mate();
    const tab = (await made.host.agentTabs.list()).find(({ tabId }) => tabId === made.tabId);
    // Its one turn ended with no report.
    for (const state of ["working", "idle"] as const) if (tab) made.run.turns.tabChanged({ tab: { ...tab, state }, changes: ["state"] });
    expect(await made.run.call("tasks.stop", { task: "QUIZ-1", caller: CALLER })).toEqual({ status: "stopped", key: "QUIZ-1", already: false });
    expect(made.fake.closedAgentTabs).toEqual([made.tabId]);
    expect(made.task().status).toBe("active");
    expect(made.branches).toContain(made.branch);
    expect(made.history().at(-1)).toMatchObject({ kind: "stopped", from: "tab-1" });
    if (tab) made.run.turns.tabChanged({ tab: { ...tab, state: "exited" }, changes: ["closed"] });
    expect(await made.run.call("tasks.stop", { task: "QUIZ-1", caller: CALLER })).toMatchObject({ already: true });
    clock.now += 86_400_000;
    await made.run.turns.look();
    // Neither sent nor on its way.
    expect([made.run.news.of(made.folder), made.run.messages.of(made.folder)]).toEqual([null, null]);
    expect(made.fake.sentAgentTexts).toEqual([]);
  });

  it("leaves a crewmate that stays to be asked for its report", async () => {
    const made = await mate();
    const [tab] = (await made.host.agentTabs.list()).filter(({ tabId }) => tabId === made.tabId);
    if (!tab) throw new Error("no tab");
    for (const state of ["working", "idle"] as const) made.run.turns.tabChanged({ tab: { ...tab, state }, changes: ["state"] });
    clock.now += 86_400_000;
    await made.run.turns.look();
    await vi.waitFor(() => expect(made.fake.sentAgentTexts).toMatchObject([{ tabId: made.tabId }]));
  });

  it("says why it does not end one at work, and what to do", async () => {
    const made = await mate();
    made.fake.updateAgentTab(made.tabId, { state: "working" });
    expect(await made.run.call("tasks.stop", { task: "QUIZ-1", caller: CALLER })).toEqual({ status: "refused", refusal: expect.stringMatching(/on a turn.*interrupt it in its tab, and run `pomade-crew stop QUIZ-1` again/) });
    expect(made.fake.closedAgentTabs).toEqual([]);
  });
});

describe("another app", () => {
  it.each(["cards.close", "cards.reply", "cards.reviseAction", "tasks.stop", "cards.emit"])("may not call %s", async (method) => {
    const made = await mate();
    const cardId = await shown(made);
    await expect(made.run.call(method, { caller: made.mate, task: "QUIZ-1", cwd: made.workspace, params: { ...MERGE, card_id: cardId, text: "Hello" } }, "bakery-app")).rejects.toThrow("Crew alone may call");
    const { saved, thread } = await made.card(cardId);
    expect(saved).toMatchObject({ state: "open", revision: 1 });
    expect(thread).toEqual([]);
    expect(made.fake.closedAgentTabs).toEqual([]);
  });

  it.each(["merge", "discard"])("may not press %s", async (button) => {
    const made = await mate();
    const cardId = await shown(made);
    await expect(made.run.call("cards.answer", { projectId: "quizlab", cardId, revision: 1, button }, "bakery-app")).rejects.toThrow("Crew alone may call");
    await made.run.landings.settled();
    expect(made.landed).toEqual([]);
    expect(made.branches).toContain(made.branch);
  });
});
