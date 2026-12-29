import { describe, expect, it } from "vitest";

import type { Held, HeldState } from "../../tasks/held";
import type { HistoryLine } from "../../tasks/onScreen";
import { type CrewFacts, crewState, nowWords, programWords, stepsOf, type WaitedTask, waitWords } from "./crewState";

const AT_WORK: CrewFacts = { task: "active", held: undefined, queued: undefined, now: "working", card: undefined, history: [] };
const DECISION = { kind: "decision", title: "Which one?" } as const;
const MERGE = { kind: "merge", title: "Merge the timer" } as const;
const held = (state: HeldState): Held => ({ state, since: 1 });

describe("a crewmate's state", () => {
  it("is what its tab does", () => {
    expect(crewState(AT_WORK)).toBe("working");
    expect(crewState({ ...AT_WORK, now: "needs-you" })).toBe("prompt");
    expect(crewState({ ...AT_WORK, now: "idle" })).toBe("idle");
    expect(crewState({ ...AT_WORK, now: "closed" })).toBe("closed");
    expect(crewState({ ...AT_WORK, now: "exited" })).toBe("closed");
    expect(crewState({ ...AT_WORK, now: "unknown" })).toBe("unknown");
  });

  it("waits on the Owner once its turn is over with a card up, and works while it is not", () => {
    expect(crewState({ ...AT_WORK, now: "idle", card: DECISION })).toBe("asks");
    expect(crewState({ ...AT_WORK, now: "idle", card: MERGE })).toBe("finished");
    expect(crewState({ ...AT_WORK, now: "closed", card: MERGE })).toBe("finished");
    expect(crewState({ ...AT_WORK, card: DECISION })).toBe("working");
  });

  it("is what holds it, before all but a closed task", () => {
    expect(crewState({ ...AT_WORK, held: held("pausing") })).toBe("pausing");
    expect(crewState({ ...AT_WORK, now: "idle", card: DECISION, held: held("paused") })).toBe("paused");
    expect(crewState({ ...AT_WORK, now: "closed", held: held("cut-off") })).toBe("cut-off");
    expect(crewState({ ...AT_WORK, now: "closed", held: held("broken") })).toBe("broken");
    expect(crewState({ ...AT_WORK, task: "done", held: held("paused") })).toBe("done");
  });

  it("tells a stop or a pause of the Owner's from an agent's, by the last one", () => {
    const facts: CrewFacts = { ...AT_WORK, now: "closed", held: held("stopped") };
    expect(crewState({ ...facts, history: [{ at: 1, kind: "stopped", from: "tab-1" }, { at: 2, kind: "stopped" }, { at: 3, kind: "message" }] })).toBe("stopped");
    expect(crewState({ ...facts, history: [{ at: 1, kind: "stopped" }, { at: 2, kind: "stopped", from: "tab-1" }] })).toBe("ended");
    expect(crewState({ ...AT_WORK, now: "idle", held: held("paused"), history: [{ at: 1, kind: "paused", from: "tab-1" }] })).toBe("held");
    // Sent on since: the line of the history holds nobody.
    expect(crewState({ ...AT_WORK, now: "idle", history: [{ at: 1, kind: "stopped" }] })).toBe("idle");
  });

  it("waits for its turn when it starts by itself, and is not started when nobody asked for it", () => {
    expect(crewState({ ...AT_WORK, task: "open", now: undefined, queued: "starts once QUIZ-1 is done" })).toBe("queued");
    expect(crewState({ ...AT_WORK, task: "open", now: undefined })).toBe("open");
  });
});

describe("a team lead and its crew", () => {
  const IDLE: CrewFacts = { ...AT_WORK, now: "idle" };
  const team = (state: NonNullable<NonNullable<CrewFacts["inCrew"]>["team"]>["state"], size = 2) => ({ team: { state, size, atWork: 0, needYou: 0, done: 0 } });
  const cost = { ownUsd: 21.3, totalUsd: 50.7, limitUsd: 50 };

  it("a lead waits for its crew, for the Owner's test, or stands at its limit; at work it works", () => {
    expect(crewState({ ...IDLE, inCrew: team("waits-for-crew") })).toBe("crew");
    expect(crewState({ ...IDLE, card: DECISION, inCrew: team("waits-for-test") })).toBe("test");
    expect(crewState({ ...IDLE, card: DECISION, inCrew: team("at-limit") })).toBe("cost");
    expect(crewState({ ...IDLE, card: DECISION, inCrew: team("needs-you") })).toBe("asks");
    expect(crewState({ ...AT_WORK, inCrew: team("working") })).toBe("working");
    expect(crewState({ ...IDLE, inCrew: team("idle") })).toBe("idle");
  });

  it("a pause tells whether it holds a crew, or came with the lead", () => {
    expect(crewState({ ...IDLE, held: held("paused"), inCrew: team("paused") })).toBe("paused-crew");
    expect(crewState({ ...IDLE, held: held("paused"), inCrew: team("paused", 0) })).toBe("paused");
    expect(crewState({ ...IDLE, held: { ...held("paused"), withLead: true } })).toBe("paused-lead");
    expect(crewState({ ...IDLE, held: { ...held("stopped"), withLead: true } })).toBe("stopped");
  });

  it("one of a crew waits for its lead, unless it waits for something else or has a card of its own up", () => {
    expect(crewState({ ...IDLE, inCrew: { unit: "idle" } })).toBe("for-lead");
    expect(crewState({ ...IDLE, inCrew: { unit: "waits" } })).toBe("idle");
    expect(crewState({ ...IDLE, card: DECISION, inCrew: { unit: "needs-you" } })).toBe("asks");
    expect(crewState({ ...IDLE, inCrew: { unit: "at-limit" } })).toBe("cost-lead");
    expect(crewState({ ...IDLE, card: DECISION, inCrew: { unit: "at-limit" } })).toBe("cost");
  });

  it("a program works for one whose turn is over, and says how far it is", () => {
    const programs = [{ id: "p", name: "Research", parts: 6, done: 4 }];
    expect(crewState({ ...IDLE, inCrew: { programs } })).toBe("program");
    expect(crewState({ ...AT_WORK, inCrew: { programs } })).toBe("working");
    expect(nowWords("program", { ...IDLE, inCrew: { programs } })).toBe("Research, 4 of 6 done");
    expect(programWords([...programs, { id: "q", name: "Tests", parts: 2, done: 0 }])).toBe("2 programs, 4 of 8 done");
    expect(programWords([{ id: "p", name: "Research", parts: 0, done: 0 }])).toBe("Research, just started");
  });

  it("says what was spent, and who stopped", () => {
    expect(nowWords("cost", { ...IDLE, inCrew: { ...team("at-limit"), cost } })).toBe("spent about $50.70 of $50; it and its crew stopped");
    expect(nowWords("cost", { ...IDLE, inCrew: { cost: { ...cost, limitUsd: null } } })).toBe("spent about $50.70; it stopped");
  });
});

describe("what a crewmate does now", () => {
  const history: HistoryLine[] = [
    { at: 1, kind: "progress", text: "Read the code.", plan: [{ label: "Read", state: "current" }] },
    { at: 2, kind: "progress", text: "\nWrote the timer.\nMore on it.", plan: [{ label: "Read", state: "done" }, { label: "Test", state: "current" }] },
    { at: 3, kind: "progress", text: "Tests run." },
  ];

  it("has the steps of its newest plan", () => {
    expect(stepsOf(history).map(({ label }) => label)).toEqual(["Read", "Test"]);
    expect(stepsOf([])).toEqual([]);
  });

  it("is its last words in one line, or its card's title while that waits", () => {
    expect(nowWords("working", { ...AT_WORK, card: undefined, history })).toBe("Tests run.");
    expect(nowWords("working", { ...AT_WORK, card: undefined, history: history.slice(0, 2) })).toBe("Wrote the timer.");
    expect(nowWords("idle", { ...AT_WORK, card: undefined, history: [...history, { at: 4, kind: "report", text: "Long.", summary: "It is done." }] })).toBe("It is done.");
    expect(nowWords("asks", { ...AT_WORK, card: DECISION, history })).toBe("Which one?");
    expect(nowWords("asks", { ...AT_WORK, card: { ...DECISION, title: "Drop `old`?" }, history })).toBe("Drop old?");
    expect(nowWords("working", { ...AT_WORK, card: undefined, history: [{ at: 1, kind: "progress", text: "`npm test` runs." }] })).toBe("npm test runs.");
    expect(nowWords("working", { ...AT_WORK, card: undefined, history: [] })).toBe("has just started");
    expect(nowWords("idle", { ...AT_WORK, card: undefined, history: [] })).toBe("has said nothing yet");
  });

  it("stands behind the state of one that is not at work any more", () => {
    const facts = { ...AT_WORK, history: [{ at: 1, kind: "progress" as const, text: "Reading the project" }] };
    expect((["paused", "held", "cut-off", "closed"] as const).map((state) => nowWords(state, facts))).toEqual(["Paused · Reading the project", "Paused · Reading the project", "Cut off · Reading the project", "Closed · Reading the project"]);
    expect(nowWords("cut-off", AT_WORK)).toBe("has said nothing yet");
  });

  it("says why a pause has not reached it, and why a task has not started", () => {
    const waits = "The crewmate waits for the Owner in its terminal.";
    expect(nowWords("pausing", { ...AT_WORK, held: { ...held("pausing"), waits }, history })).toBe(waits);
    expect(nowWords("pausing", { ...AT_WORK, held: held("pausing"), history })).toBe("Tests run.");
    expect(nowWords("queued", { ...AT_WORK, queued: "starts once QUIZ-1 is done" })).toBe("starts once QUIZ-1 is done");
  });

  it("names what of a task's waits is not done", () => {
    const [done, open, active, dropped] = (["done", "open", "active", "dropped"] as const).map((status, at) => ({ key: `QUIZ-${at + 1}`, status })) as [WaitedTask, WaitedTask, WaitedTask, WaitedTask];
    expect(waitWords([done, open])).toBe("starts once QUIZ-2 is done");
    expect(waitWords([open, active])).toBe("starts once QUIZ-2 and QUIZ-3 are done");
    expect(waitWords([open, dropped])).toBe("waits on QUIZ-4, which was dropped");
    expect(waitWords([done])).toBe("starts in a moment");
  });
});
