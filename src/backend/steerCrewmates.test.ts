// Crewmates that are paused, stopped, broken or cut off: what each hold keeps from them, and what sends them on.

import { cardPaths } from "pomade-kit/cards";
import type { AgentExitReason, JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import { APP_ID } from "../app.ts";
import type { TaskReadAnswer } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { answerDelivery } from "./answerDelivery.ts";
import { ownerOfProject } from "./caller.ts";
import { CHOICES, NO_LINKS, savedCard } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";
import { taskService } from "./taskService.ts";
import { CALLER, type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const MINUTE = 60_000;
/** How long a held crewmate works before it counts as going on. */
const WORK_LASTS_MS = 150;
/** Nothing is sent again after a restart: the text says of no message that it is below. */
const AFTER_RESTART = "The app closed - a quit or a crash - in the middle of your last turn, which may already have done part of it.";
const PAUSE = "This is Crew's message on your task QUIZ-1.\n\nThis task is paused.";
const TASK = "0a1b2c3d";
type State = "working" | "needs-you" | "idle" | "exited";
type Read = Extract<TaskReadAnswer, { status: "ok" }>;

type World = TaskWorld & {
  crew: () => Crew;
  folder: string;
  call: (method: string, params?: Record<string, JsonValue>) => Promise<JsonValue>;
  read: () => Promise<Read>;
  held: () => Promise<string | undefined>;
  report: (params?: object) => Promise<string>;
  tab: (state: State) => Promise<void>;
  /** The crewmate's process ends, as Pomade tells it, and its tab with it. */
  ends: (reason: AgentExitReason) => Promise<void>;
  later: (ms: number) => Promise<void>;
  /** Crew stops and starts again; with `run`, over a new run of Pomade whose tabs are restored and hold no agent. */
  restart: (run?: string) => Promise<void>;
  toStarter: () => Promise<string[]>;
  toCrewmate: () => Promise<string[]>;
};

/** QUIZ-1 with its crewmate on a turn, in the session `c-1`, started from the tab `tab-1`. */
async function world({ sessions = true } = {}): Promise<World> {
  const made = await taskWorld(sessions ? { sessions: [{ agentId: "claude", sessionId: "c-1" }] } : {});
  const { host, fake } = made;
  let at = NOW;
  const now = (): number => at;
  const agentTabs = () => host.agentTabs;
  const start = () => {
    const crew = crewOf(made, now, { workLastsMs: WORK_LASTS_MS });
    const delivery = answerDelivery({ state: made.state, agentOf: () => ({ tabId: null, sessionId: "c-1" }), agentTabs, changed: () => {}, say: () => {}, now });
    const handlers = {
      ...taskService({ ...made, ...crew, agentTabs, now, firstTryMs: 50 }),
      ...cardService({ store: crew.cards, workspace: made.workspace, agentTabs, delivery, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: () => {}, now }),
    };
    return { crew, delivery, handlers };
  };
  let on = start();
  on.crew.steering.pomadeRuns("run-1");
  await host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", cwd: "quizlab", background: true });
  const first = fake.agentTabs.at(-1)?.tabId ?? "";
  fake.updateAgentTab(first, { sessionId: "c-1", state: "working" }, "first");
  const folder = putTask(made, taskRecord({ id: TASK, worktreeDir: "quizlab", startedBy: { tabId: "tab-1", sessionId: "s-1" }, crewmate: { agentId: "claude", tabId: first, sessionId: "c-1" } }));
  on.crew.states.started(folder, NOW);
  const tabNow = () => fake.agentTabs.filter(({ sessionId }) => sessionId === "c-1").at(-1);
  // As the backend hears Pomade.
  await host.events.subscribe("agentTab.changed", (change) => {
    on.crew.crewmates.tabChanged(change);
    if (change.changes.includes("opened")) on.crew.steering.tabOpened(change.tab);
    on.crew.states.tabChanged(change);
    on.crew.turns.tabChanged(change);
    on.crew.steers.tabChanged(change.tab);
    on.crew.messages.tabChanged(change.tab);
    on.crew.news.tabChanged(change.tab);
  });
  const settled = async (): Promise<void> => {
    await new Promise((done) => setTimeout(done, 30));
  };
  const look = async (): Promise<void> => {
    await on.crew.states.look();
    await on.crew.turns.look();
    await settled();
  };
  const call: World["call"] = async (method, params = { task: "QUIZ-1" }) => {
    const answer = await on.handlers[method]?.(params, { from: APP_ID });
    await settled();
    return answer ?? null;
  };
  const read = async (): Promise<Read> => (await call("tasks.read")) as unknown as Read;
  const sentTo = async (session: string): Promise<string[]> => {
    await settled();
    const tabs = fake.agentTabs.filter(({ sessionId }) => sessionId === session).map(({ tabId }) => tabId);
    return fake.sentAgentTexts.filter(({ tabId }) => tabs.includes(tabId)).map(({ text }) => text);
  };
  return {
    ...made,
    crew: () => on.crew,
    folder,
    call,
    read,
    held: async () => (await read()).held?.state,
    async report(params = {}) {
      const answer = await on.crew.crewmateCalls.report({ tabId: tabNow()?.tabId ?? "", projectId: "quizlab" }, { text: "The timer works now.", ...params }, fake.agentTabs);
      return "text" in answer ? answer.text : JSON.stringify(answer);
    },
    async tab(state) {
      fake.updateAgentTab(tabNow()?.tabId ?? "", { state });
      await settled();
    },
    async ends(reason) {
      const tab = tabNow();
      if (!tab) throw new Error("no tab");
      const { tabId, projectId, agentId, sessionId } = tab;
      on.crew.steering.tabExited({ tabId, projectId, agentId, sessionId, reason });
      if (reason === "quit") fake.updateAgentTab(tabId, { state: "exited" });
      else fake.closeAgentTab(tabId);
      await settled();
    },
    async later(ms) {
      await settled();
      for (const end = at + ms; at < end; ) {
        at = Math.min(at + MINUTE / 2, end);
        await on.crew.states.look();
      }
      await look();
      await look();
    },
    async restart(run) {
      await settled();
      on.crew.stop();
      on.delivery.stop();
      if (run !== undefined) {
        const tab = tabNow();
        // The backend is down, so it hears nothing of it.
        const { crew } = on;
        on = { ...on, crew: { ...crew, crewmates: { ...crew.crewmates, tabChanged: () => {} }, states: { ...crew.states, tabChanged: () => {} }, turns: { ...crew.turns, tabChanged: () => {} }, messages: { ...crew.messages, tabChanged: () => {} }, news: { ...crew.news, tabChanged: () => {} } } };
        if (tab) fake.updateAgentTab(tab.tabId, { state: "exited" });
        await settled();
      }
      on = start();
      on.crew.steering.pomadeRuns(run ?? "run-1");
      await look();
    },
    toStarter: () => sentTo("s-1"),
    toCrewmate: () => sentTo("c-1"),
  };
}

describe("a crewmate that is paused", () => {
  it("is told to finish its step, and its report then wakes nobody and it is asked for nothing", async () => {
    const { call, tab, report, later, held, toStarter, toCrewmate, read } = await world();
    expect(await call("tasks.pause")).toEqual({ status: "pausing", key: "QUIZ-1" });
    expect(await toCrewmate()).toEqual([expect.stringContaining(PAUSE)]);
    expect(await report({ needs_firstmate: "Merge the branch." })).toContain("hears of it once the task goes on");
    expect(await held()).toBe("pausing");
    await tab("idle");
    expect(await held()).toBe("paused");
    await later(3 * 60 * MINUTE);
    expect(await toStarter()).toEqual([]);
    expect(await toCrewmate()).toHaveLength(1);
    expect((await read()).history.map(({ kind }) => kind)).toEqual(["paused", "report"]);
  });

  it("stays so when the text begins a turn of its own, and has its report told once it went on", async () => {
    const { call, tab, report, later, held, toStarter, toCrewmate } = await world();
    await call("tasks.pause");
    await report({ needs_firstmate: "Merge the branch." });
    await tab("idle");
    await tab("working");
    expect(await held()).toBe("pausing");
    await tab("idle");
    expect(await held()).toBe("paused");
    await later(MINUTE);
    expect(await call("tasks.continue")).toEqual({ status: "sent-on", key: "QUIZ-1" });
    expect(await held()).toBeUndefined();
    expect((await toCrewmate()).at(-1)).toContain("The pause is over.");
    expect((await toCrewmate()).at(-1)).not.toContain(AFTER_RESTART);
    expect((await toCrewmate()).at(-1)).not.toContain("Nobody refused");
    await tab("working");
    expect(await toStarter()).toEqual([]);
    await tab("idle");
    await expect.poll(toStarter).toEqual([expect.stringContaining("Merge the branch.")]);
  });

  it("is not shown as paused while the text cannot reach it", async () => {
    const { call, tab, held, read, toCrewmate, later } = await world();
    await tab("needs-you");
    expect(await call("tasks.pause")).toEqual({ status: "pausing", key: "QUIZ-1", waits: "The crewmate waits for the Owner in its terminal." });
    await later(MINUTE);
    expect((await read()).held).toMatchObject({ state: "pausing", waits: expect.stringContaining("terminal") });
    expect(await toCrewmate()).toEqual([]);
    // A second press changes nothing.
    expect(await call("tasks.pause")).toMatchObject({ status: "pausing" });
    await tab("working");
    await later(MINUTE);
    expect(await toCrewmate()).toHaveLength(1);
    await tab("idle");
    expect(await held()).toBe("paused");
  });

  it("is told nothing when it has no turn, and its check-back does not come", async () => {
    const { call, tab, report, later, toCrewmate, held } = await world();
    await report({ check_back: { minutes: 30, waiting_for: "the build" } });
    await tab("idle");
    expect(await call("tasks.pause")).toEqual({ status: "paused", key: "QUIZ-1" });
    await later(60 * MINUTE);
    expect(await toCrewmate()).toEqual([]);
    expect(await held()).toBe("paused");
  });

  it("gets an agent's message once it goes on, after the text that sends it on", async () => {
    const { call, tab, later, toCrewmate, held } = await world();
    await tab("idle");
    await call("tasks.pause");
    expect(await call("tasks.send", { task: "QUIZ-1", text: "Use 20 seconds.", caller: CALLER })).toMatchObject({ status: "waiting", reason: expect.stringContaining("pomade-crew continue") });
    await later(20 * MINUTE);
    expect(await toCrewmate()).toEqual([]);
    expect(await held()).toBe("paused");
    await call("tasks.continue");
    expect(await toCrewmate()).toEqual([expect.stringContaining("The pause is over."), expect.stringContaining("Use 20 seconds.")]);
  });

  it.each<[string, (w: World) => Promise<unknown>, string]>([
    ["a message of the Owner's", ({ call }) => call("tasks.send", { task: "QUIZ-1", text: "Use 20 seconds." }), "Use 20 seconds."],
    ["one from a terminal with no agent", ({ call }) => call("tasks.send", { task: "QUIZ-1", text: "Use 20 seconds.", caller: { tabId: "tab-shell", projectId: "quizlab" } }), "Use 20 seconds."],
    ["the Owner's answer to its card", async ({ call }) => call("cards.answer", { ownerId: "quizlab", cardId: "card-shelf-flour", button: "buy", revision: 1, words: "Two bags." }), "Two bags."],
  ])("goes on with %s", async (_what, speak, words) => {
    const made = await world();
    const saved = savedCard("flour", { actions: CHOICES }, { now: NOW });
    const { cards } = made.crew();
    cards.files.put({ ...saved, owner: ownerOfProject("quizlab"), card: { ...saved.card, taskId: TASK } });
    cards.index.follow(cardPaths({ owner: ownerOfProject("quizlab"), cardId: "card-shelf-flour" }).card);
    await made.tab("idle");
    await made.call("tasks.pause");
    await speak(made);
    expect(await made.toCrewmate()).toEqual([expect.stringContaining(words)]);
    expect(await made.held()).toBeUndefined();
  });

  it("goes on when the Owner has it work in its terminal", async () => {
    const { call, tab, later, held } = await world();
    await tab("idle");
    await call("tasks.pause");
    await later(MINUTE);
    await tab("working");
    await expect.poll(held).toBeUndefined();
  });

  it("stays so when its session is brought back and looks at work for a moment", async () => {
    const { call, tab, later, held, toCrewmate } = await world();
    await tab("idle");
    await call("tasks.pause");
    await later(MINUTE);
    await tab("working");
    await tab("idle");
    await new Promise((done) => setTimeout(done, WORK_LASTS_MS * 2));
    expect(await held()).toBe("paused");
    expect(await toCrewmate()).toEqual([]);
  });
});

describe("a restart of Pomade", () => {
  it("cuts off the crewmate at work, which is asked for nothing until it is sent on with the note", async () => {
    const { restart, later, held, toStarter, toCrewmate, report, call, fake, tab } = await world();
    await report({ finished: true });
    await restart("run-2");
    expect(await held()).toBe("cut-off");
    // The project is opened, which brings its session back.
    await tab("idle");
    // It may look at work for a moment.
    await tab("working");
    await tab("idle");
    await new Promise((done) => setTimeout(done, WORK_LASTS_MS * 2));
    await later(60 * MINUTE);
    expect(await held()).toBe("cut-off");
    expect(await toStarter()).toEqual([]);
    expect(await toCrewmate()).toEqual([]);
    expect(await call("tasks.continueAll", {})).toEqual({ status: "done", sentOn: ["QUIZ-1"], left: [] });
    expect(await toCrewmate()).toEqual([expect.stringContaining(AFTER_RESTART)]);
    expect((await toCrewmate()).at(-1)).toMatch(/Nobody refused or interrupted you[^]*Before you repeat a step, check what already took effect/);
    expect(fake.openedAgentTabs).toHaveLength(1);
    expect(await held()).toBeUndefined();
  });

  it("cuts a crewmate off no more once it reports, however short its turn is", async () => {
    const { restart, held, tab, report, toStarter } = await world();
    await restart("run-2");
    await tab("working");
    expect(await held()).toBe("cut-off");
    await report({ needs_firstmate: "Merge the branch." });
    expect(await held()).toBeUndefined();
    await tab("idle");
    expect(await toStarter()).toEqual([expect.stringContaining("Merge the branch.")]);
  });

  it("is told by Pomade's quit too, while Crew still runs", async () => {
    const { ends, restart, held, report, toStarter, read } = await world();
    await report({});
    await ends("quit");
    expect(await held()).toBe("cut-off");
    await restart("run-2");
    expect(await held()).toBe("cut-off");
    expect(await toStarter()).toEqual([]);
    expect((await read()).history.filter(({ kind }) => kind === "cut-off")).toHaveLength(1);
  });

  it("leaves a pause as it is, and one that was coming about is one", async () => {
    const { call, restart, held, toCrewmate, tab } = await world();
    await call("tasks.pause");
    await restart("run-2");
    expect(await held()).toBe("paused");
    expect(await call("tasks.continueAll", {})).toEqual({ status: "done", sentOn: [], left: [] });
    await tab("idle");
    await call("tasks.continue");
    // Its turn did not come to its end.
    expect((await toCrewmate()).at(-1)).toContain(AFTER_RESTART);
  });

  it("holds the check-back of a crewmate that waited for one", async () => {
    const { report, tab, restart, later, held, toCrewmate, call } = await world();
    await report({ check_back: { minutes: 30, waiting_for: "the build" } });
    await tab("idle");
    await restart("run-2");
    expect(await held()).toBe("cut-off");
    await tab("idle");
    await later(60 * MINUTE);
    expect(await toCrewmate()).toEqual([]);
    await call("tasks.continueAll", {});
    expect(await toCrewmate()).toEqual([expect.stringContaining("What you had left running in your terminal has ended.")]);
  });

  it("holds nobody whose turn was over, and one of Crew alone holds nobody", async () => {
    const { tab, restart, held } = await world();
    await restart();
    expect(await held()).toBeUndefined();
    await tab("idle");
    await restart("run-2");
    expect(await held()).toBeUndefined();
  });

  it("brings the ended session back with the Owner's words, the note first", async () => {
    const { restart, call, toCrewmate, fake, held } = await world();
    await restart("run-2");
    await call("tasks.send", { task: "QUIZ-1", text: "Use 20 seconds." });
    expect(fake.openedAgentTabs.at(-1)).toMatchObject({ sessionId: "c-1", mode: "full-autonomy", background: true, crewmate: true });
    await expect.poll(toCrewmate).toEqual([expect.stringContaining(AFTER_RESTART), expect.stringContaining("Use 20 seconds.")]);
    expect(await held()).toBeUndefined();
  });
});

describe("Stop", () => {
  const kinds = async ({ read }: World): Promise<string[]> => (await read()).history.map(({ kind }) => kind);
  const tabOf = ({ fake }: World): string => fake.agentTabs.at(-1)?.tabId ?? "";

  it.each<State>(["working", "needs-you"])("ends a crewmate whose tab is %s at once, asks it for nothing, and Continue brings it back", async (state) => {
    const made = await world();
    const { tab, call, held, later, toCrewmate, toStarter, fake } = made;
    await tab(state);
    const tabId = tabOf(made);
    expect(await call("tasks.stop")).toEqual({ status: "stopped", key: "QUIZ-1", already: false });
    expect([fake.interruptedAgentTabs, fake.closedAgentTabs]).toEqual([[tabId], [tabId]]);
    expect(await held()).toBe("stopped");
    expect((await made.read()).task.status).toBe("active");
    await later(60 * MINUTE);
    expect([await toStarter(), await kinds(made)]).toEqual([[], ["stopped"]]);
    expect(await call("tasks.continue")).toMatchObject({ status: "sent-on" });
    expect(await toCrewmate()).toEqual([expect.stringContaining("check what already took effect")]);
    expect(await held()).toBeUndefined();
  });

  it("closes the session of one whose turn ends by itself at that moment", async () => {
    const made = await world();
    const { call, fake, host, tab } = made;
    const tabId = tabOf(made);
    const interrupt = host.agentTabs.interrupt.bind(host.agentTabs);
    vi.spyOn(host.agentTabs, "interrupt").mockImplementation(async () => {
      await tab("idle");
      return interrupt(tabId);
    });
    expect(await call("tasks.stop")).toEqual({ status: "stopped", key: "QUIZ-1", already: false });
    expect([fake.interruptedAgentTabs, fake.closedAgentTabs]).toEqual([[], [tabId]]);
    expect(await kinds(made)).toEqual(["stopped"]);
  });

  it("is done when the tab goes on the way, and when there is none", async () => {
    const made = await world();
    const { call, host, ends, held } = made;
    vi.spyOn(host.agentTabs, "interrupt").mockImplementationOnce(async () => {
      await ends("tab-closed");
      return { interrupted: false, reason: "unknown-tab" };
    });
    expect(await call("tasks.stop")).toEqual({ status: "stopped", key: "QUIZ-1", already: false });
    expect(await call("tasks.stop")).toEqual({ status: "stopped", key: "QUIZ-1", already: true });
    expect([await held(), await kinds(made)]).toEqual(["stopped", ["stopped"]]);
  });

  it("pressed twice is one stop", async () => {
    const made = await world();
    const { call, fake } = made;
    const [first, second] = await Promise.all([call("tasks.stop"), call("tasks.stop")]);
    expect(second).toEqual(first);
    expect(first).toEqual({ status: "stopped", key: "QUIZ-1", already: false });
    expect([fake.interruptedAgentTabs.length, fake.closedAgentTabs.length]).toEqual([1, 1]);
    expect(await kinds(made)).toEqual(["stopped"]);
  });

  it("cuts short the turn that began right after the first one was", async () => {
    const made = await world();
    const { call, fake, host, tab } = made;
    const interrupt = host.agentTabs.interrupt.bind(host.agentTabs);
    vi.spyOn(host.agentTabs, "interrupt").mockImplementationOnce(async (tabId) => {
      const said = await interrupt(tabId);
      await tab("working");
      return said;
    });
    expect(await call("tasks.stop")).toMatchObject({ status: "stopped" });
    expect(fake.interruptedAgentTabs).toHaveLength(2);
  });

  it("leaves a crewmate at work, not held, when its turn does not end", async () => {
    const made = await world();
    const { call, fake, held } = made;
    fake.refuseAgentInterrupt(tabOf(made), "working");
    expect(await call("tasks.stop")).toEqual({ status: "refused", why: "working", refusal: expect.stringContaining("The crewmate of QUIZ-1 was not stopped. Its turn did not end in time.") });
    expect([await held(), await kinds(made), fake.closedAgentTabs]).toEqual([undefined, [], []]);
    fake.refuseAgentInterrupt(tabOf(made), null);
    expect(await call("tasks.stop")).toMatchObject({ status: "stopped" });
  });

  it("still ends an idle one when the interrupt fails, and none at work", async () => {
    const made = await world();
    const { call, tab, host, crew } = made;
    vi.spyOn(host.agentTabs, "interrupt").mockRejectedValue(new HostError("unknown-method", "no such method"));
    expect(await call("tasks.stop")).toMatchObject({ status: "refused", why: "working" });
    expect(crew().say.join()).toContain("was not interrupted");
    await tab("idle");
    expect(await call("tasks.stop")).toMatchObject({ status: "stopped" });
  });

  it("ends with it what the last turn left running in the background", async () => {
    const made = await world();
    const { call, fake, tab, host } = made;
    await tab("idle");
    const tabId = tabOf(made);
    fake.setAgentBackgroundWork(tabId, true);
    expect(await host.agentTabs.close(tabId)).toEqual({ closed: false, reason: "working" });
    expect(await call("tasks.stop")).toMatchObject({ status: "stopped" });
    expect(fake.closedAgentTabs).toEqual([tabId]);
  });

  it("holds the crewmate as paused when its turn was ended and the Owner's unsent text keeps its session", async () => {
    const made = await world();
    const { call, fake, host, held, later, toCrewmate, toStarter } = made;
    fake.setAgentDraft(tabOf(made), true);
    // Pomade says so of a tab that shows `needs-you` for the draft alone; the kit's stand-in answers `needs-you`.
    vi.spyOn(host.agentTabs, "close").mockResolvedValueOnce({ closed: false, reason: "draft" });
    expect(await call("tasks.stop")).toEqual({ status: "refused", why: "draft", paused: true, refusal: expect.stringContaining("was ended and it is paused, but its session is still open.") });
    expect(await held()).toBe("paused");
    await later(3 * 60 * MINUTE);
    expect([await toCrewmate(), await toStarter(), await kinds(made)]).toEqual([[], [], ["paused"]]);
    fake.setAgentDraft(tabOf(made), false);
    fake.updateAgentTab(tabOf(made), { state: "idle" });
    expect(await call("tasks.stop")).toMatchObject({ status: "stopped" });
  });

  it("starts no turn with a message that waited, and gives it after Continue", async () => {
    const { call, tab, toCrewmate, fake } = await world();
    await tab("needs-you");
    expect(await call("tasks.send", { task: "QUIZ-1", text: "Use 20 seconds." })).toMatchObject({ status: "waiting" });
    expect(await call("tasks.stop")).toMatchObject({ status: "stopped" });
    expect([fake.sentAgentTexts, fake.interruptedAgentTabs.length]).toEqual([[], 1]);
    await call("tasks.continue");
    await expect.poll(toCrewmate).toEqual([expect.stringContaining("Your session had ended"), expect.stringContaining("Use 20 seconds.")]);
  });
});

describe("a session that ended", () => {
  it.each<[AgentExitReason, string]>([["crash", "broken"], ["tab-closed", "stopped"], ["exit", "stopped"]])("by %s leaves the crewmate %s, and Continue brings it back", async (reason, state) => {
    const { ends, held, call, fake, toCrewmate, read, restart } = await world();
    await ends(reason);
    expect(await held()).toBe(state);
    expect((await read()).history.map(({ kind }) => kind)).toEqual([state]);
    expect(await call("tasks.pause")).toMatchObject({ status: "refused", refusal: expect.stringContaining("is not running") });
    await restart("run-2");
    expect(await call("tasks.continueAll", {})).toEqual({ status: "done", sentOn: [], left: [] });
    expect(await held()).toBe(state);
    expect(await call("tasks.continue")).toMatchObject({ status: "sent-on" });
    expect(fake.openedAgentTabs.at(-1)).toMatchObject({ sessionId: "c-1", background: true });
    expect(await toCrewmate()).toEqual([expect.stringContaining("Your session had ended, and is open again.")]);
    expect(await held()).toBeUndefined();
  });

  it("by Crew's Stop is no news of its own, and keeps the Owner's words until Continue", async () => {
    const { tab, call, held, read, fake, crew, toCrewmate } = await world();
    await tab("idle");
    const { tabId = "" } = fake.agentTabs.at(-1) ?? {};
    expect(await call("tasks.stop")).toEqual({ status: "stopped", key: "QUIZ-1", already: false });
    crew().steering.tabExited({ tabId, projectId: "quizlab", agentId: "claude", sessionId: "c-1", reason: "tab-closed" });
    expect((await read()).history.map(({ kind }) => kind)).toEqual(["stopped"]);
    expect(await call("tasks.send", { task: "QUIZ-1", text: "Use 20 seconds." })).toMatchObject({ status: "waiting" });
    expect(await held()).toBe("stopped");
    expect(fake.openedAgentTabs).toHaveLength(1);
    await call("tasks.continue");
    await expect.poll(toCrewmate).toEqual([expect.stringContaining("Your session had ended"), expect.stringContaining("Use 20 seconds.")]);
  });

  it("stays as it is, with nothing kept for later, when it cannot be brought back", async () => {
    const { ends, call, held, crew, folder } = await world({ sessions: false });
    await ends("crash");
    expect(await call("tasks.continue")).toEqual({ status: "refused", refusal: expect.stringContaining("The crewmate of QUIZ-1 was not sent on. Pomade could not resume") });
    expect(await held()).toBe("broken");
    expect(crew().messages.of(folder)).toBeNull();
  });
});

it("sends on those that were cut off in one group, the groups in it included", async () => {
  const made = await taskWorld({
    projects: [
      { id: "quizlab", name: "QuizLab", root: "quizlab", group: "games" },
      { id: "bakery", name: "Bakery", root: "bakery", group: "shops" },
    ],
    groups: [{ id: "home", name: "Home" }, { id: "games", name: "Games", parent: "home" }, { id: "shops", name: "Shops" }, { id: "shops-2", name: "shops" }],
    sessions: ["c-1", "c-2", "c-4"].map((sessionId) => ({ agentId: "claude", sessionId })),
  });
  const { steering, states } = crewOf(made, () => NOW);
  steering.pomadeRuns("run-1");
  const [quiz, bakery] = [
    taskRecord({ worktreeDir: "quizlab", crewmate: { agentId: "claude", tabId: "tab-8", sessionId: "c-1" } }),
    taskRecord({ id: "00000002", key: "BAKE-1", projectId: "bakery", worktreeDir: "bakery", crewmate: { agentId: "claude", tabId: "tab-9", sessionId: "c-2" } }),
  ];
  for (const task of [quiz, bakery]) states.started(putTask(made, task), NOW);
  // On another Mac.
  putTask(made, taskRecord({ id: "00000003", key: "BAKE-2", seq: 2, projectId: "bakery", crewmate: { agentId: "claude", tabId: "tab-7", sessionId: "c-3" } }));
  steering.pomadeRuns("run-2");
  expect(await steering.sendAllOn("Attic")).toMatchObject({ status: "refused" });
  expect(await steering.sendAllOn("Shops")).toMatchObject({ status: "refused", refusal: expect.stringContaining("shops, shops-2") });
  // Started for Shops, before its project went to another group.
  const moved = taskRecord({ id: "00000004", key: "QUIZ-4", seq: 4, groupId: "shops", worktreeDir: "quizlab", crewmate: { agentId: "claude", tabId: "tab-6", sessionId: "c-4" } });
  states.started(putTask(made, moved), NOW);
  steering.pomadeRuns("run-3");
  expect(await steering.sendAllOn("home")).toEqual({ status: "done", sentOn: [quiz.key], left: [] });
  expect(await steering.sendAllOn("games")).toMatchObject({ sentOn: ["QUIZ-4"] });
  expect(await steering.sendAllOn()).toEqual({ status: "done", sentOn: ["BAKE-1"], left: [] });
});

it("refuses to send on a crewmate that nothing holds, and one whose task is closed", async () => {
  const { call, tab, files, index } = await world();
  expect(await call("tasks.continue")).toMatchObject({ status: "refused", refusal: expect.stringContaining("at work already") });
  await tab("idle");
  expect(await call("tasks.continue")).toMatchObject({ status: "refused", refusal: expect.stringContaining("is not held") });
  putTask({ files, index }, taskRecord({ id: "00000009", key: "QUIZ-9", seq: 9, status: "done" }));
  for (const method of ["tasks.pause", "tasks.continue"]) expect(await call(method, { task: "QUIZ-9" })).toMatchObject({ status: "refused", refusal: expect.stringContaining("is done") });
  expect(await call("tasks.pause", { task: "ZZ-1" })).toEqual({ status: "missing" });
});
