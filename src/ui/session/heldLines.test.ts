import { describe, expect, it } from "vitest";

import type { SessionLine } from "../../engine/sessionApi";
import { callsThatRun, cardOf, diffWords, elapsedWords, type HeldLines, linesAfter, liveWords, plural, withEarlier } from "./heldLines";

const said = (id: string, text = id): SessionLine => ({ kind: "said", id, at: 0, text });
const call = (id: string, answered: boolean): SessionLine => ({ kind: "tool", id, at: 0, name: "Bash", target: "ls", reading: "", result: answered ? { ref: id, lines: 1, preview: "ok", error: false, pictures: [] } : null });
const ids = (held: HeldLines | undefined): string[] | undefined => held?.lines.map(({ id }) => id);
const HELD: HeldLines = { from: 10, oldest: 4, revision: "r1", lines: [said("a"), said("b"), said("c")] };

describe("the lines a view holds", () => {
  it("take in what moved, from the first line that did", () => {
    const next = linesAfter(HELD, { base: "r1", from: 12, oldest: 4, revision: "r2", lines: [said("c2"), said("d")] });
    expect([next?.from, next?.revision, ids(next)]).toEqual([10, "r2", ["a", "b", "c2", "d"]]);
  });

  it("are read anew when the answer is to other lines, or leaves some out", () => {
    const part = { from: 12, oldest: 4, revision: "r3", lines: [said("d")] };
    expect(linesAfter(HELD, { ...part, base: "r2" })).toBeUndefined();
    expect(linesAfter(undefined, { ...part, base: "r2" })).toBeUndefined();
    expect(linesAfter(HELD, { ...part, base: "r1", from: 14 })).toBeUndefined();
    expect(ids(linesAfter(HELD, { ...part, base: null }))).toEqual(["d"]);
  });

  it("take in the ones before, unless they came too late", () => {
    expect(ids(withEarlier(HELD, { from: 8, oldest: 4, lines: [said("y"), said("z")] }))).toEqual(["y", "z", "a", "b", "c"]);
    expect(withEarlier(HELD, { from: 4, oldest: 4, lines: [said("y")] })).toBe(HELD);
  });
});

it("knows which calls run: those without an answer since the agent was last told something", () => {
  const told: SessionLine = { kind: "sent", id: "t", at: 0, from: "owner", text: "go" };
  const lines = [call("old", false), told, call("done", true), call("now", false), { ...told, id: "q", waits: "queued" } as const];
  expect([...callsThatRun(lines, true)]).toEqual(["now"]);
  expect(callsThatRun(lines, false).size).toBe(0);
});

it("shows no live word that a line holds already", () => {
  expect(liveWords([said("a", "First. Second.")], " Second. ")).toBe("");
  expect(liveWords([said("a", "First.")], "Second")).toBe("Second");
});

it("finds the card a line names, by its author's id or the newest of its title", () => {
  const cards = [{ id: "card-t1-new", title: "Colors" }, { id: "card-t1-old", title: "Colors" }];
  expect(cardOf(cards, { named: "old", title: "Colors" })?.id).toBe("card-t1-old");
  expect(cardOf(cards, { named: null, title: "Colors" })?.id).toBe("card-t1-new");
  expect(cardOf(cards, { named: null, title: "Other" })).toBeUndefined();
});

it("says counts, changes and times in words", () => {
  expect([plural(1240, "earlier line"), plural(1, "line")]).toEqual(["1,240 earlier lines", "1 line"]);
  expect([diffWords({ added: 2, removed: 1, rows: [], more: 0 }), diffWords({ added: 0, removed: 1, rows: [], more: 0 })]).toEqual(["Added 2 lines, removed 1 line", "Removed 1 line"]);
  expect([elapsedWords(12_400), elapsedWords(245_000), elapsedWords(3_720_000)]).toEqual(["12s", "4m 05s", "1h 02m"]);
});
