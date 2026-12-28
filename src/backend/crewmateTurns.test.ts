// What a crewmate's turns lead to: which report the agent that started it is told, a check-back, and a turn
// that ends with no report.

import { describe, expect, it } from "vitest";

import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const MINUTE = 60_000;
const DONE = "A question closes after 30 seconds. The timer's tests pass.";
const HEAD = "This is Crew's news of task QUIZ-1. You started its crewmate, so you are its first mate.";
const OWN = "This is Crew's message on your task QUIZ-1.";

type State = "working" | "needs-you" | "idle" | "exited";
type World = TaskWorld & {
  report: (params: object) => Promise<void>;
  /** The crewmate's tab goes into a state, as Pomade's event says it. */
  tab: (state: State) => Promise<void>;
  closeTab: () => Promise<void>;
  /** The time goes on, and Crew looks. */
  later: (minutes: number) => Promise<void>;
  /** Crew's backend stops and starts again. */
  restart: () => Promise<void>;
  crew: () => Crew;
  toStarter: () => Promise<string[]>;
  toCrewmate: () => Promise<string[]>;
};

/** QUIZ-1 with its crewmate at work in a tab of its own, started from the tab `tab-1`. */
async function world(fields: Partial<TaskRecord> = {}): Promise<World> {
  const made = await taskWorld();
  const { host, fake } = made;
  let at = NOW;
  let crew = crewOf(made, () => at);
  await host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", cwd: "quizlab", background: true });
  const tabId = fake.agentTabs.at(-1)?.tabId ?? "";
  fake.updateAgentTab(tabId, { state: "working" });
  putTask(made, taskRecord({ startedBy: { tabId: "tab-1", sessionId: "s-1" }, crewmate: { agentId: "claude", tabId }, ...fields }));
  const settled = async (): Promise<void> => {
    const [folder = ""] = made.files.folders();
    await Promise.all([crew.news.settled(folder), crew.messages.settled(folder)]);
  };
  const sentTo = async (to: string): Promise<string[]> => {
    await settled();
    return fake.sentAgentTexts.filter((sent) => sent.tabId === to).map(({ text }) => text);
  };
  const changed = async (changes: ("state" | "closed")[]): Promise<void> => {
    const tab = (await host.agentTabs.list()).find((each) => each.tabId === tabId) ?? gone;
    if (tab) crew.turns.tabChanged({ tab, changes });
  };
  let gone = (await host.agentTabs.list()).find((each) => each.tabId === tabId);
  return {
    ...made,
    report: async (params) => {
      const answer = await crew.crewmateCalls.report({ tabId, projectId: "quizlab" }, { text: DONE, ...params }, await host.agentTabs.list());
      expect(answer).toMatchObject({ status: "answered" });
    },
    tab: async (state) => {
      fake.updateAgentTab(tabId, { state });
      gone = (await host.agentTabs.list()).find((each) => each.tabId === tabId);
      await changed(["state"]);
    },
    closeTab: async () => {
      fake.closeAgentTab(tabId);
      await changed(["closed"]);
    },
    later: async (minutes) => {
      await settled();
      at += minutes * MINUTE;
      await crew.turns.look();
      await crew.turns.look();
    },
    restart: async () => {
      await settled();
      crew.turns.stop();
      crew.news.stop();
      crew.messages.stop();
      crew = crewOf(made, () => at);
    },
    crew: () => crew,
    toStarter: () => sentTo("tab-1"),
    toCrewmate: () => sentTo(tabId),
  };
}

describe("a report", () => {
  it("is told when the turn ends, whole, and once", async () => {
    const { report, tab, toStarter, restart, later } = await world();
    await report({});
    await tab("needs-you");
    expect(await toStarter()).toEqual([]);
    await restart();
    await tab("idle");
    expect(await toStarter()).toEqual([`${HEAD}\n\n[fm-op] The crewmate reported on task QUIZ-1 "Add a timer": ${DONE}`]);
    await later(120);
    expect(await toStarter()).toHaveLength(1);
  });

  it("counts by the last one of a turn", async () => {
    const { report, tab, toStarter } = await world();
    await report({ text: "The timer is half done." });
    await report({ finished: true });
    await tab("idle");
    expect(await toStarter()).toEqual([expect.stringContaining(`: ${DONE} It declared its work finished`)]);
  });

  it("that asks the Group Leader to act is told at once, and not again at the turn's end", async () => {
    const { report, tab, toStarter } = await world();
    await report({ needs_firstmate: "Merge the branch." });
    expect(await toStarter()).toEqual([expect.stringContaining("It asks the first mate to act: Merge the branch.")]);
    await report({ needs_firstmate: "Merge the branch." });
    await tab("idle");
    expect(await toStarter()).toHaveLength(1);
  });

  it("names the follow-up filed in the turn", async () => {
    const { crew, report, tab, toStarter, fake, host } = await world();
    const tabId = fake.agentTabs.at(-1)?.tabId ?? "";
    await crew().crewmateCalls.followup({ tabId, projectId: "quizlab" }, { title: "Mute the tick", goal: "It is quiet.", why: "It is loud." }, await host.agentTabs.list());
    await report({});
    await tab("idle");
    expect(await toStarter()).toEqual([expect.stringContaining('Filed this turn: QUIZ-2 "Mute the tick" (not blocking).')]);
  });

  it("that waits on work underway is not told, and holds the question for a report", async () => {
    const made = await world();
    putTask(made, taskRecord({ id: "00000002", key: "QUIZ-2", seq: 2, crewmate: { agentId: "claude", tabId: "tab-1" } }));
    await made.report({ waits_on: ["QUIZ-2"] });
    await made.tab("idle");
    await made.later(60);
    expect(await made.toStarter()).toEqual([]);
    // A turn of its own that ends in silence: it still waits.
    await made.tab("working");
    await made.tab("idle");
    await made.later(60);
    expect(await made.toCrewmate()).toEqual([]);
  });

  it("is kept for an agent whose session is in no tab, and told when it is back", async () => {
    const { report, tab, toStarter, fake, crew, host } = await world({ startedBy: { tabId: "tab-8", sessionId: "s-8" } });
    await report({});
    await tab("idle");
    expect(await toStarter()).toEqual([]);
    fake.updateAgentTab("tab-1", { sessionId: "s-8" });
    const [starter] = await host.agentTabs.list();
    if (starter) crew().news.tabChanged(starter);
    expect(await toStarter()).toHaveLength(1);
  });
});

describe("a check-back", () => {
  it("wakes the crewmate once, at its time after the turn's end", async () => {
    const { report, tab, later, toCrewmate, toStarter } = await world();
    await report({ check_back: { minutes: 30, waiting_for: "the build" } });
    await tab("idle");
    await later(29);
    expect(await toCrewmate()).toEqual([]);
    await later(1);
    expect(await toCrewmate()).toEqual([`${OWN}\n\nThe time this task was waiting for has come (the build). Carry on from where you stopped.`]);
    await later(60);
    expect(await toCrewmate()).toHaveLength(1);
    expect(await toStarter()).toEqual([]);
  });

  it("that fell due while Crew was closed comes once at its start", async () => {
    const { report, tab, later, restart, toCrewmate } = await world();
    await report({ check_back: { minutes: 30, waiting_for: "the build" } });
    await tab("idle");
    await restart();
    await later(300);
    await restart();
    await later(300);
    expect(await toCrewmate()).toHaveLength(1);
  });

  it("is over when a turn starts before its time", async () => {
    const { report, tab, later, toCrewmate } = await world();
    await report({ check_back: { minutes: 30, waiting_for: "the build" } });
    await tab("idle");
    await tab("working");
    await later(60);
    expect(await toCrewmate()).toEqual([]);
  });
});

describe("a turn that ends with no report", () => {
  const nudge = `${OWN}\n\nYou stopped with nothing running and nothing up for the captain to decide.`;

  it("has the crewmate asked once, then the agent that started it told once", async () => {
    const { tab, later, restart, toCrewmate, toStarter } = await world();
    await tab("idle");
    await later(9);
    expect(await toCrewmate()).toEqual([]);
    await later(1);
    expect(await toCrewmate()).toEqual([expect.stringContaining(nudge)]);
    // The question starts a turn, which ends in silence too.
    await tab("working");
    await tab("idle");
    await restart();
    await later(9);
    expect(await toStarter()).toEqual([]);
    await later(1);
    expect(await toStarter()).toEqual([expect.stringContaining("has been idle for 10m with nothing running, nothing queued and no card up; the host's nudge did not move it.")]);
    await later(600);
    expect(await toCrewmate()).toHaveLength(1);
    expect(await toStarter()).toHaveLength(1);
  });

  it("starts over with a turn of the crewmate's own", async () => {
    const { tab, later, toCrewmate } = await world();
    await tab("idle");
    await later(10);
    await tab("working");
    await tab("idle");
    await tab("working");
    await tab("idle");
    await later(10);
    expect(await toCrewmate()).toHaveLength(2);
  });

  it("asks nothing of a crewmate whose tab is closed, and says so to the agent that started it", async () => {
    const { closeTab, later, toStarter } = await world();
    await closeTab();
    await later(19);
    expect(await toStarter()).toEqual([]);
    await later(1);
    expect(await toStarter()).toEqual([expect.stringContaining(`${HEAD} Its session is open in no tab.\n\n`)]);
  });

  it("asks nothing once the work was reported finished", async () => {
    const { report, tab, later, toCrewmate } = await world();
    await report({ finished: true });
    await tab("idle");
    await tab("working");
    await tab("idle");
    await later(60);
    expect(await toCrewmate()).toEqual([]);
  });

  it("is seen without its event, by the next look", async () => {
    const { fake, later, toCrewmate } = await world();
    fake.updateAgentTab(fake.agentTabs.at(-1)?.tabId ?? "", { state: "idle" });
    await later(1);
    await later(10);
    expect(await toCrewmate()).toHaveLength(1);
  });
});
