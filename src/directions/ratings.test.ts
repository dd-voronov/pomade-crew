import { describe, expect, it } from "vitest";

import { RISK_DIMENSIONS } from "../process/ported/shared/risk.ts";
import { type Ratings, ratingsIn, unmetIn } from "./ratings.ts";

const ALL = [...RISK_DIMENSIONS];
const limits = (text: string) => {
  const read = ratingsIn(text);
  return read.names === "ratings" ? { asks: read.asks, limits: read.limits.map(({ dimensions, most }) => [dimensions.length === ALL.length ? "all" : dimensions.join(" "), most]) } : read.names;
};

describe("the ratings a direction names", () => {
  it.each<[string, string, string, boolean]>([
    ["Merge without asking when low on everything.", "all", "low", false],
    ["Changes that are low on every dimension merge without asking me", "all", "low", false],
    ["Merge low-risk changes without a card.", "all", "low", false],
    ["Merge when low on evidence, undo and blast radius.", "blast undo evidence", "low", false],
    ["Docs merge without asking if evidence is low.", "evidence", "low", false],
    ["Merge when at most medium on blast radius", "blast", "medium", false],
    ["Merge without asking when nothing is rated high.", "all", "medium", false],
    ["Merge with no high risk.", "all", "medium", false],
    ["Merge when low on everything, otherwise ask me.", "all", "low", true],
    ["Always ask me before merging unless low on everything", "all", "low", true],
    ["Ask when high on novelty.", "novelty", "medium", true],
    ["Ask me before you merge anything rated high.", "all", "medium", true],
    ["Merge docs without asking unless high on evidence or undo.", "undo evidence", "medium", false],
    ["Never merge high-risk changes", "all", "medium", true],
    ["Ask when medium or higher on sensitivity.", "sensitivity", "low", true],
  ])("%s", (text, named, most, asks) => {
    expect(limits(text)).toEqual({ asks, limits: [[named, most]] });
  });

  it("are none in a line that names none", () => {
    for (const text of ["Docs only merges without asking.", "Merge dependency updates without asking.", "Ask before you merge prices.", "Keep every question short."]) expect(ratingsIn(text), text).toEqual({ names: "none" });
  });

  it.each([
    "Merge when high on evidence.",
    "Merge when it is not low on undo.",
    "Ask when low on evidence.",
    "Do not merge when low on evidence.",
    "When low on evidence, ask me.",
    "Merge when low on everything but evidence.",
    "Merge when low on everything. Ask before you touch prices.",
    "Merge when the risk is fine.",
    "Merge when low on everything or urgent.",
    "Merge when low on everything, or when I am away.",
    "Merge when everything but undo is low.",
    "Merge without asking when medium.",
    "Merge when most ratings are low.",
    "Do not ask when high on evidence.",
    "Ask unless high on evidence.",
    "Вливай без вопросов, если риск низкий.",
    "Merge when low on everything unless a price changed.",
  ])("are unclear in: %s", (text) => {
    expect(ratingsIn(text).names).toBe("unclear");
  });

  it("say whether an unclear line asks of a merge", () => {
    expect(ratingsIn("Ask when low on evidence.")).toEqual({ names: "unclear", asks: true });
    expect(ratingsIn("Ask Nora about low prices.")).toEqual({ names: "unclear", asks: false });
    expect(ratingsIn("Merge when high on evidence.")).toEqual({ names: "unclear", asks: false });
  });
});

describe("a limit", () => {
  const low = (more: Ratings = {}): Ratings => ({ ...Object.fromEntries(ALL.map((name) => [name, { level: "low", why: "One label." }])), ...more });

  it("is met by ratings at it or lower, and by none that is missing", () => {
    const everything = [{ dimensions: ALL, most: "low" as const }];
    expect(unmetIn(everything, low())).toEqual({ missing: [], above: [] });
    expect(unmetIn(everything, low({ undo: { level: "medium", why: "x" } }))).toEqual({ missing: [], above: ["undo"] });
    const { evidence: _evidence, ...most } = low();
    expect(unmetIn(everything, most)).toEqual({ missing: ["evidence"], above: [] });
    expect(unmetIn([{ dimensions: ["undo"], most: "medium" }], most)).toEqual({ missing: [], above: [] });
    expect(unmetIn(everything, {}).missing).toEqual(ALL);
  });
});
