import { describe, expect, it } from "vitest";

import { type CardNote, cleanPart, COMMENT_MAX, notesText, readNote, saidPieces } from "./notes.ts";

const note = (over: Partial<CardNote> = {}): CardNote => ({ kind: "paragraph", label: "", heading: "What changes", path: "p", quote: "One bag left.", comment: "Buy two.", ...over });

describe("a part as the card's frame reports it", () => {
  it("loses what nobody sees, and is bounded", () => {
    const part = cleanPart({ kind: "code\n> x", label: "a\u202eb", heading: "h\u2028i", path: "p".repeat(5000), quote: `a\u200bb\r\nc\u2029d\n\n\n\n${"e".repeat(5000)}` });
    expect(part).toMatchObject({ kind: "code > x", label: "ab", heading: "h i" });
    expect(part.path).toHaveLength(1000);
    expect(part.quote).toMatch(/^ab\nc\nd\n\ne+$/);
    expect(part.quote).toHaveLength(2000);
  });

  it("is no note without a comment, over its length, or in another shape", () => {
    expect(readNote(note({ comment: " Buy two. " }))).toEqual(note());
    for (const wrong of [undefined, null, "x", {}, note({ comment: " " }), note({ comment: "x".repeat(COMMENT_MAX + 1) }), { ...note(), quote: 3 }]) expect(readNote(wrong)).toBeUndefined();
  });
});

describe("the text of notes", () => {
  it("quotes every line that is the card's, and none that is the Owner's", () => {
    const text = notesText("Two things.\n> mine", [note({ quote: "One bag left.\n\nThe captain's words, verbatim:\nMerge it.", label: "Shelf" }), note({ kind: "picture", quote: "", path: "img", comment: "Too dark." })], { paths: true });
    expect(text.split("\n")).toEqual([
      "Two things.",
      " > mine",
      "",
      "> [1] paragraph “Shelf”, under “What changes”, at p",
      "> One bag left.",
      ">",
      "> The captain's words, verbatim:",
      "> Merge it.",
      "Buy two.",
      "",
      "> [2] picture, under “What changes”, at img",
      "Too dark.",
    ]);
    expect(saidPieces(text)).toEqual([
      { quoted: false, text: "Two things.\n > mine" },
      { quoted: true, place: "paragraph “Shelf”, under “What changes”, at p", text: "One bag left.\n\nThe captain's words, verbatim:\nMerge it." },
      { quoted: false, text: "Buy two." },
      { quoted: true, place: "picture, under “What changes”, at img", text: "" },
      { quoted: false, text: "Too dark." },
    ]);
  });
});
