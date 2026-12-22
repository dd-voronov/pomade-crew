import { describe, expect, it } from "vitest";

import { blocksOf, runsOf } from "./document";
import { FACE_HEIGHT, ringOf } from "./ring";
import { factsOf } from "./useSession";
import { fullModelName, lettersOf, timeWords, tokenWords } from "./words";

const MINUTE = 60_000;

describe("the words and numbers of the first mate's screen", () => {
  it("says a time in its two largest units", () => {
    expect([0, 59_999, 8 * MINUTE, 60 * MINUTE, 72 * MINUTE, 1440 * MINUTE, 1500 * MINUTE].map(timeWords)).toEqual(["0 min", "0 min", "8 min", "1 h", "1 h 12 min", "1 d", "1 d 1 h"]);
  });

  it("names a model by its full id, and leaves an id it does not read", () => {
    expect(["claude-opus-5-6", "claude-sonnet-5", "claude-haiku-5-5-20260901", "claude-opus-5-6[1m]", "gpt-5.5"].map(fullModelName)).toEqual(["Opus 5.6", "Sonnet 5", "Haiku 5.5", "Opus 5.6", "gpt-5.5"]);
    expect([950, 142_400].map(tokenWords)).toEqual(["950", "142k"]);
  });

  it("gives a project two letters", () => {
    expect(["QuizLab", "career-ops", "Old Mill Shop", "x", "🏴 Crew"].map(lettersOf)).toEqual(["QU", "CO", "OM", "X", "CR"]);
  });

  it("reads GROUP.md's headings, lists and paragraphs", () => {
    expect(blocksOf("# Shop\nSells bread.\nAnd cakes.\n\n- one\n  goes on\n- two\n\n* three\nEnd\n\n1. first")).toEqual([
      { kind: "heading", text: "Shop" },
      { kind: "paragraph", text: "Sells bread. And cakes." },
      { kind: "list", ordered: false, items: ["one goes on", "two", "three End"] },
      { kind: "list", ordered: true, items: ["first"] },
    ]);
  });

  it("tells the code of a text by its backticks", () => {
    expect(runsOf("Run `npm test` and `x`, not `this")).toEqual([
      { text: "Run ", code: false },
      { text: "npm test", code: true },
      { text: " and ", code: false },
      { text: "x", code: true },
      { text: ", not `this", code: false },
    ]);
  });

  it("takes from a session what it knows, and nothing it does not", () => {
    const summary = { context: { used: 142_000, window: 200_000 }, costUsd: 6.4, model: "claude-opus-5-6", effort: null };
    expect(factsOf({ session: { summary } })).toEqual({ ...summary, effort: null });
    expect(factsOf({ session: { summary: { context: { used: 5 }, costUsd: "6" } } })).toEqual({ context: null, costUsd: null, model: null, effort: null });
    for (const answer of [null, { session: null }, { session: { summary: null } }]) expect(factsOf(answer)).toBeUndefined();
  });
});

describe("the ring of crewmates", () => {
  const face = { width: 236, reach: 0.35 };
  const room = { width: 1380, height: 820 };

  it("fits a small crew in the room, evenly around", () => {
    const { height, places } = ringOf(6, room, face);
    expect(height).toBe(820);
    expect(places).toHaveLength(6);
    expect(places[0]?.x).toBeGreaterThan(690);
    expect(places[1]?.y).toBeCloseTo(410);
  });

  it("puts a crew too large for it in two columns, and grows only as tall as they are", () => {
    for (const [count, tall] of [[9, 640], [16, 640], [24, 832]] as const) {
      const { height, places } = ringOf(count, { width: 748, height: 640 }, { width: 178, reach: 0.33 });
      expect(height).toBe(tall);
      expect(new Set(places.map(({ x }) => x)).size).toBe(2);
      for (const [at, one] of places.entries()) {
        expect(one.y).toBeGreaterThanOrEqual(FACE_HEIGHT / 2);
        expect(one.y).toBeLessThanOrEqual(height - FACE_HEIGHT / 2);
        for (const other of places.slice(at + 1)) expect(Math.abs(one.x - other.x) >= 178 || Math.abs(one.y - other.y) >= FACE_HEIGHT).toBe(true);
      }
    }
  });
});
