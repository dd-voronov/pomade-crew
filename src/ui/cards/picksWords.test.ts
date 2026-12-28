import { describe, expect, it } from "vitest";

import { picksOf } from "./picksWords";

const QUESTIONS = new Map([["fee", "What does shipping cost?"], ["per", "Count it once for:"], ["note", ""], ["hold", null]]);

describe("the picks under a message", () => {
  it("name each question as the card asks it, with the answer's own words", () => {
    expect(
      picksOf(
        [
          { name: "fee", values: ["flat"], labels: ["Flat rate"], changed: true },
          { name: "per", values: ["order"], labels: ["Each order"], changed: false, skipped: true },
          { name: "note", values: ["Until spring"], changed: true },
        ],
        QUESTIONS,
      ),
    ).toEqual([
      { question: "What does shipping cost?", answer: "Flat rate", isDefault: false },
      { question: "Count it once for:", answer: "Each order", isDefault: true },
      { question: "note", answer: "Until spring", isDefault: false },
    ]);
  });

  it("join several, with what was written instead", () => {
    expect(picksOf([{ name: "fee", values: ["a", "b"], labels: ["One", ""], changed: true, written: "And a third" }], QUESTIONS)[0]?.answer).toBe("One, b, And a third");
  });

  it("leave out what the card brings along and what has no answer; a question that is gone goes by its name", () => {
    expect(
      picksOf(
        [
          { name: "hold", values: ["7"], changed: false },
          { name: "fee", values: [], changed: false },
          { name: "old", values: ["x"], changed: true },
        ],
        QUESTIONS,
      ),
    ).toEqual([{ question: "old", answer: "x", isDefault: false }]);
  });
});
