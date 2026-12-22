// What is written of a crewmate's states, on a clock the test sets: from its tab, from its cards, and over the gaps in
// which Crew did not run.

import { cardPaths } from "pomade-kit/cards";
import { expect, it } from "vitest";

import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import { CHOICES, savedCard } from "./cards.fixture.ts";
import { acrossGap } from "./crewmateStates.ts";
import { type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TASK = { id: "0a1b2c3d" };

type State = "working" | "needs-you" | "idle" | "exited";
type World = TaskWorld & {
  crew: () => Crew;
  /** The crewmate's tab goes into a state, as Pomade's event says it. */
  tab: (state: State | "closed") => Promise<void>;
  /** The time goes on with Crew running, or not. */
  later: (ms: number) => Promise<void>;
  away: (ms: number) => void;
  /** Crew is killed, and starts again. */
  restart: () => Promise<void>;
  /** The crewmate puts a card up, or the Owner answers it. */
  ask: (id?: string, note?: boolean) => void;
  answer: (id?: string) => void;
  /** The states written, with the minute of each. */
  lines: () => [number, string][];
  times: () => NonNullable<ReturnType<Crew["timesOf"]>>;
};

async function world(fields: Partial<TaskRecord> = {}, { started = true } = {}): Promise<World> {
  const made = await taskWorld();
  const { host, fake, files } = made;
  let at = NOW;
  let crew = crewOf(made, () => at);
  const { tabId } = await host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", cwd: "quizlab", background: true });
  fake.updateAgentTab(tabId, { state: "working" });
  const folder = putTask(made, taskRecord({ crewmate: { agentId: "claude", tabId }, ...fields }));
  if (started) crew.states.started(folder, NOW);
  const place = (id: string) => ({ owner: ownerOfProject("quizlab"), cardId: `card-shelf-${id}` });
  const changed = (id: string): void => {
    crew.cards.index.follow(cardPaths(place(id)).card);
    crew.states.cardsChanged();
  };
  const listed = async () => (await host.agentTabs.list()).find((each) => each.tabId === tabId);
  return {
    ...made,
    crew: () => crew,
    async tab(state) {
      const before = await listed();
      if (state === "closed") fake.closeAgentTab(tabId);
      else fake.updateAgentTab(tabId, { state });
      const tab = (await listed()) ?? before;
      if (tab) crew.states.tabChanged({ tab, changes: [state === "closed" ? "closed" : "state"] });
    },
    async later(ms) {
      for (const end = at + ms; at < end; ) {
        at = Math.min(at + 30_000, end);
        await crew.states.look();
      }
    },
    away: (ms) => void (at += ms),
    async restart() {
      crew.states.stop();
      crew = crewOf(made, () => at);
      await crew.states.look();
    },
    ask(id = "flour", note = false) {
      const saved = savedCard(id, note ? {} : { actions: CHOICES }, { now: at });
      crew.cards.files.put({ ...saved, card: { ...saved.card, taskId: TASK.id } });
      changed(id);
    },
    answer(id = "flour") {
      expect(crew.cards.files.answer(place(id), { button: "buy", revision: 1, at })).toMatchObject({ ok: true });
      changed(id);
    },
    lines: () => files.states(folder).map(({ at: moment, state }) => [(moment - NOW) / MINUTE, state]),
    times() {
      const read = files.read(folder);
      const times = read.status === "ok" ? crew.timesOf(read.task) : null;
      if (!times?.parts) throw new Error("no times");
      const { working, paused, waiting, stopped, idle } = times.parts;
      expect(working + paused + waiting + stopped + idle + times.unrecorded).toBe(times.turnaround);
      return times;
    },
  };
}

it("writes each change of the crewmate's state once, and leaves the task's history to what happened", async () => {
  const { tab, later, ask, answer, lines, times, files } = await world();
  await later(10 * MINUTE);
  await tab("needs-you");
  await later(MINUTE);
  await tab("working");
  ask();
  await later(5 * MINUTE);
  await tab("idle");
  await later(60 * MINUTE);
  answer();
  await later(MINUTE);
  await tab("working");
  await later(3 * MINUTE);
  await tab("idle");
  ask("news", true);
  await later(2 * MINUTE);
  await tab("closed");
  await later(MINUTE);
  // The card up during the turn is a wait only once the turn is over, and a note is none.
  expect(lines()).toEqual([[0, "working"], [10, "waiting"], [11, "working"], [16, "waiting"], [76, "idle"], [77, "working"], [80, "idle"], [82, "stopped"]]);
  expect(times()).toMatchObject({ turnaround: 83 * MINUTE, unrecorded: 0, parts: { working: 18 * MINUTE, waiting: 61 * MINUTE, idle: 3 * MINUTE, stopped: MINUTE } });
  expect(files.history(files.folders()[0] ?? "")).toEqual([]);
});

it("counts no work for the time Crew was not running after it was killed in the middle of a turn", async () => {
  const { later, away, restart, lines, times } = await world();
  await later(10 * MINUTE);
  away(20_000);
  const before = 10 * MINUTE + 20_000;
  away(8 * HOUR);
  await restart();
  // The crewmate went on by itself, and is at work now.
  expect(lines()).toEqual([[0, "working"], [10, "stopped"], [(before + 8 * HOUR) / MINUTE, "working"]]);
  const { parts } = times();
  expect(Math.abs((parts?.working ?? 0) - before)).toBeLessThanOrEqual(MINUTE);
  expect(parts?.stopped).toBeGreaterThanOrEqual(8 * HOUR);
});

it("goes on counting the wait for the Owner over that gap while a card asks for a decision", async () => {
  const { later, away, restart, ask, tab, lines, times } = await world();
  ask();
  await later(10 * MINUTE);
  away(8 * HOUR);
  await restart();
  expect(lines()).toEqual([[0, "working"], [10, "waiting"], [490, "working"]]);
  await tab("idle");
  away(HOUR);
  await restart();
  expect(lines()).toHaveLength(4);
  expect(times().parts).toEqual({ working: 10 * MINUTE, paused: 0, waiting: 9 * HOUR, stopped: 0, idle: 0 });
});

it("takes a sleep of the Mac, and Pomade being away, for a gap", async () => {
  const made = await world();
  await made.later(MINUTE);
  made.away(HOUR);
  // Before the look that writes it down, too.
  expect(made.times().parts).toMatchObject({ working: MINUTE, stopped: HOUR });
  await made.crew().states.look();
  expect(made.lines()).toEqual([[0, "working"], [1, "stopped"], [61, "working"]]);
});

it("counts the time paused as neither work nor waiting, also with a card up, over a gap and in a terminal opened again", async () => {
  const { crew, tab, later, away, restart, ask, times, lines, files } = await world();
  const [folder = ""] = files.folders();
  await later(10 * MINUTE);
  ask();
  const read = files.read(folder);
  if (read.status !== "ok") throw new Error(read.status);
  await crew().steering.pause({ folder, task: read.task });
  await later(2 * MINUTE);
  await tab("idle");
  await later(5 * MINUTE);
  away(8 * HOUR);
  await restart();
  await tab("needs-you");
  await later(3 * MINUTE);
  await tab("working");
  await later(MINUTE);
  expect(lines()).toEqual([[0, "working"], [12, "paused"], [500, "working"]]);
  expect(times().parts).toEqual({ working: 13 * MINUTE, paused: 8 * MINUTE + 8 * HOUR, waiting: 0, stopped: 0, idle: 0 });
});

it("takes no gap from a short restart or a clock set back", async () => {
  const { later, away, restart, lines } = await world();
  await later(10 * MINUTE);
  away(50_000);
  await restart();
  away(-HOUR);
  await restart();
  expect(lines()).toEqual([[0, "working"]]);
});

it("writes nothing of a crewmate that is on another Mac", async () => {
  const { later, lines } = await world({ crewmate: { agentId: "claude", tabId: "tab-elsewhere", sessionId: "c-9" } }, { started: false });
  await later(5 * MINUTE);
  expect(lines()).toEqual([]);
});

it("begins with a crewmate that was at work before Crew kept its states", async () => {
  const { later, away, lines, times } = await world({}, { started: false });
  away(HOUR);
  await later(MINUTE);
  expect(lines()).toEqual([[60.5, "working"]]);
  expect(times()).toMatchObject({ unrecorded: 60.5 * MINUTE });
});

it.each<[string, Parameters<typeof acrossGap>[0], [number, string][]]>([
  ["none", [], [[100, "stopped"]]],
  ["one closed before", [{ from: 10, to: 90 }], [[100, "stopped"]]],
  ["one open all along", [{ from: 10, to: null }], [[100, "waiting"]]],
  ["one another Mac closed", [{ from: 10, to: 150 }], [[100, "waiting"], [150, "stopped"]]],
  ["one raised right before the stop", [{ from: 105, to: null }], [[100, "stopped"], [105, "waiting"]]],
])("counts a gap with this card: %s", (_what, decisions, expected) => {
  expect(acrossGap(decisions, 100, 200).map(({ at, state }) => [at, state])).toEqual(expected);
});
