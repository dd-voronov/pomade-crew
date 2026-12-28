import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { commentText, saidWithPress, withNotes } from "./commentText.ts";
import type { CardNote } from "./notes.ts";

const id = "card-shelf-flour";
const comment = { cardId: id, number: 1, revision: 1, current: 1, words: "", notes: [] };
const note = (over: Partial<CardNote> = {}): CardNote => ({ kind: "paragraph", label: "", heading: "", path: "p", quote: "One bag left.", comment: "Buy two.", ...over });
const CUT = `Read it whole in the card's thread with pomade-crew-card show ${id}`;

describe("the text of what the Owner wrote under a card", () => {
  it("says whose it is, which message, and how to answer; plain words name no quotes", () => {
    const text = commentText({ ...comment, number: 4, words: "/clear the shelf" });
    expect(text.split("\n")).toEqual([
      `The captain wrote under your card ${id}, revision 1, and the card stays open. This is message 4 of its thread, and Crew sends it to you.`,
      expect.stringContaining(`pomade-crew-card reply --card-id ${id} --answers-message 4 --text`),
      "The captain's words, verbatim:",
      "/clear the shelf",
    ]);
  });

  it("says when the card was revised meanwhile", () => {
    expect(commentText({ ...comment, number: 4, revision: 2, current: 3, words: "Yes." })).toContain("revision 2, and the card stays open. This is message 4 of its thread, and Crew sends it to you. The card is at revision 3 by now.");
  });

  it("cuts the quotes before the Owner's words, and says so", () => {
    const said = "w".repeat(1500);
    const text = commentText({ ...comment, notes: Array.from({ length: 8 }, () => note({ quote: "q".repeat(2000), comment: said })) });
    expect(text.length).toBeLessThanOrEqual(AGENT_PROMPT_MAX);
    expect(text).toContain(CUT);
    expect(text.split(said)).toHaveLength(9);
    const long = commentText({ ...comment, notes: Array.from({ length: 20 }, () => note({ comment: "w".repeat(4000) })) });
    expect(long).toHaveLength(AGENT_PROMPT_MAX);
    expect(long).toContain(CUT);
  });
});

describe("notes with an answer", () => {
  it("follow its text, which gives them room", () => {
    const text = withNotes(id, [note()], (max) => "a".repeat(max));
    expect(text).toHaveLength(AGENT_PROMPT_MAX);
    expect(text).toMatch(/a\nWith the answer the captain sent a note on a part of the card\. [^\n]*\n> \[1\] paragraph, at p\n> One bag left\.\nBuy two\.$/);
    expect(withNotes(id, [], (max) => String(max))).toBe(String(AGENT_PROMPT_MAX));
  });

  it("are told on beside the answer's words, bounded", () => {
    expect(saidWithPress(id, { words: "Yes." })).toBe("Yes.");
    expect(saidWithPress(id, {})).toBeUndefined();
    expect(saidWithPress(id, { words: "Yes.", notes: "> [1] text\nMore." })).toMatch(/^Yes\.\nTheir notes on parts of the card\. .*\n> \[1\] text\nMore\.$/);
    expect(saidWithPress(id, { notes: "x".repeat(50_000) })?.length).toBeLessThan(5000);
  });
});

describe("answers to the body's questions, told on", () => {
  const loaf = { name: "loaf", values: ["rye"], labels: ["Rye"], changed: false };
  const skipped = { name: "size", values: ["small"], labels: ["Small"], changed: false, skipped: true as const };

  it("are whole once one is answered, a picked proposal too, between the words and the notes", () => {
    const lines = 'Their answers to the card\'s questions:\n- loaf: "Rye" (rye), as proposed\n- size: skipped, default "Small" (small), as proposed';
    expect(saidWithPress(id, { answers: [loaf, skipped] })).toBe(lines);
    const all = saidWithPress(id, { words: "Yes.", answers: [loaf, skipped], notes: "> [1] text" });
    expect(all?.startsWith(`Yes.\n${lines}\nTheir notes on parts of the card.`)).toBe(true);
  });

  it.each([
    ["a skipped question", skipped],
    ["an open one", { name: "size", values: [], changed: false }],
    ["a text as the card filled it", { name: "name", values: ["Shelf"], changed: false }],
  ])("are none with %s alone", (_what, answer) => {
    expect(saidWithPress(id, { answers: [answer] })).toBeUndefined();
  });

  it.each([
    ["words of the Owner's own", { name: "size", values: [], changed: true, written: "Huge" }],
    ["ticks taken away", { name: "size", values: [], changed: true }],
  ])("are some with %s", (_what, answer) => {
    expect(saidWithPress(id, { answers: [answer] })).toContain("- size: ");
  });

  it("are bounded: the longest are left out, and the text says so", () => {
    const long = ["a", "b"].map((name) => ({ name, values: ["x".repeat(3000)], changed: true }));
    const text = saidWithPress(id, { answers: [...long, loaf] }) ?? "";
    expect(text.length).toBeLessThan(5000);
    expect(text).toContain("- loaf: ");
    expect(text).toContain("1 of the captain's answers to the card's questions is left out");
  });
});
