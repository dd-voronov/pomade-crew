import { describe, expect, it } from "vitest";

import type { Held, HeldState } from "../../tasks/held";
import type { HistoryLine } from "../../tasks/onScreen";
import { type CrewFacts, crewState, nowWords, stepsOf, type WaitedTask, waitWords } from "./crewState";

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
