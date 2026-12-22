import { describe, expect, it } from "vitest";

import { type CardDraft, isEmpty, readDraft } from "./unsent";

const DRAFT: CardDraft = { words: "", answers: [], putBack: undefined, notes: [] };
const block = { kind: "block", path: "p", role: "paragraph", label: "" };

describe("a draft", () => {
  it("is none while it holds only what the body offers by itself", () => {
    expect(isEmpty({ ...DRAFT, answers: [{ name: "when", values: ["monday"], changed: false, skipped: true }] })).toBe(true);
    expect(isEmpty({ ...DRAFT, answers: [{ name: "when", values: ["friday"], changed: true }] })).toBe(false);
    expect(isEmpty({ ...DRAFT, words: "Yes" })).toBe(false);
  });

  it("is read back without what does not read as one", () => {
    for (const none of [null, "x", []]) expect(readDraft(none)).toBeUndefined();
    const kept = { words: 3, answers: [null, { name: "when", values: ["friday"], changed: true }], notes: [{ id: "a", anchor: block, comment: "" }, { id: "b", anchor: { kind: "script" }, kind: "text", label: "", heading: "", path: "", quote: "", comment: "Hi" }] };
    expect(readDraft(kept)).toEqual({ ...DRAFT, answers: [{ name: "when", values: ["friday"], changed: true }] });
  });
});
