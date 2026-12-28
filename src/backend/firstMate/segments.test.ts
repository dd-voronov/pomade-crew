import { describe, expect, it } from "vitest";

import { cut, piecesOf, wordsOf } from "./segments.ts";

const all = (pieces: readonly string[]): number[] => pieces.map((_, at) => at + 1);

describe("cut", () => {
  it("cuts at lines, sentences and pauses", () => {
    expect(cut("The basket forgets what is in it when I close the tab. Payroll should be ready two days earlier this month, because of the holidays.")).toEqual([
      "The basket forgets what is in it when I close the tab. ",
      "Payroll should be ready two days earlier this month,",
      " because of the holidays.",
    ]);
    expect(cut("Fix the oven\nand the till")).toEqual(["Fix the oven\n", "and the till"]);
    expect(cut("Печь не греет. Проверь её, пожалуйста — срочно")).toEqual(["Печь не греет. ", "Проверь её,", " пожалуйста —", " срочно"]);
  });

  it("leaves numbers, times, links and joined words whole", () => {
    for (const text of ["It costs 1,500 at 10:30", "See https://example.com/a,b;c:d", "The follow-up e-mail", "🥐🥐"]) expect(cut(text)).toEqual([text]);
  });

  it("keeps a block of code and a quoted block in one piece", () => {
    const code = "```ts\nconst a = 1; // one, two. Three.\n\n~~~\n```\n";
    const quote = "> It broke, he says. Again.\n> Really.\n";
    expect(cut(`Look at this:\n${code}${quote}What is it?`)).toEqual(["Look at this:\n", code, quote, "What is it?"]);
    // One that was never closed goes to the end.
    expect(cut("Here\n~~~\na, b. C.\nd")).toEqual(["Here\n", "~~~\na, b. C.\nd"]);
    expect(cut("```\n```\nNext, please")).toEqual(["```\n```\n", "Next,", " please"]);
  });

  it("has no blank piece", () => {
    expect(cut("\n\n  One.\n\n\nTwo.\n\n")).toEqual(["\n\n  One.\n\n\n", "Two.\n\n"]);
    expect(cut("  \n")).toEqual(["  \n"]);
    expect(cut("")).toEqual([]);
  });

  it("gives the message back, character for character", () => {
    const parts = ["The till ", "касса", ", ", "; ", ": ", " — ", " - ", ". ", "? ", "!", "\n", "\r\n", "\n\n", "```", "~~~~", "> ", "👩‍🍳", "🇪🇸", "\u00a0", "\t", "e.g. ", "1,5", "«да»", "…", "  ", "\u2028", "e\u0301", "\ud83e"];
    let seed = 7;
    const next = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 3000; round += 1) {
      const text = Array.from({ length: next(25) }, () => parts[next(parts.length)]).join("");
      const pieces = cut(text);
      expect(pieces.join("")).toBe(text);
      if (text.trim() !== "") expect(pieces.filter((piece) => piece.trim() === "")).toEqual([]);
      expect(wordsOf(pieces, all(pieces))).toBe(text.trim());
    }
  });
});

it("knows which pieces are of one sentence", () => {
  const sentencesOf = (text: string): number[] => piecesOf(text).map(({ sentence }) => sentence);
  expect(sentencesOf("Tomatoes: when, and where? Then the beans.")).toEqual([0, 0, 0, 1]);
  expect(sentencesOf("Two things:\n- the till\n- the oven")).toEqual([0, 0, 1]);
  expect(sentencesOf("\n\nOne.\n\nTwo.")).toEqual([0, 1]);
});

describe("wordsOf", () => {
  const pieces = cut("One, two.\r\n\r\nThree. Four.");
  it("joins neighbours as they stood, and others by a line break", () => {
    expect(pieces).toEqual(["One,", " two.\r\n\r\n", "Three. ", "Four."]);
    expect(wordsOf(pieces, [2, 3])).toBe("two.\r\n\r\nThree.");
    expect(wordsOf(pieces, [4, 1, 1])).toBe("One,\nFour.");
  });
});
