import { describe, expect, it } from "vitest";

import { type Entry, itemsOf, lineOf, withItem, withItems } from "./document.ts";
import { firstText } from "./words.ts";

const entry = (over: Partial<Entry>): Entry => ({ text: "Ask first.", mateOnly: false, isNew: false, ...over });
const bare = ({ start: _start, end: _end, marker: _marker, ...rest }: ReturnType<typeof itemsOf>[number]): Entry => rest;

describe("a line of a list", () => {
  it.each<[string, Entry]>([
    ["Ask first.", entry({})],
    ["Ask first. [first mate only]", entry({ mateOnly: true })],
    ["Ask first. [New]", entry({ isNew: true })],
    ["Ask first. [project: QuizLab]", entry({ project: { name: "QuizLab" } })],
    ["Ask first. [project: Quiz (old) (quizlab); new]", entry({ project: { name: "Quiz (old)", id: "quizlab" }, isNew: true })],
    ["Ask first. [new; suggested by the first mate: two merges went wrong; both on a Friday]", entry({ isNew: true, suggestedBy: "the first mate", why: "two merges went wrong; both on a Friday" })],
    ["See [the guide]", entry({ text: "See [the guide]" })],
    ["Ask first. [new; or old]", entry({ text: "Ask first. [new; or old]" })],
    ["[ ] Ask first.", entry({ text: "[ ] Ask first." })],
  ])("reads %s", (line, read) => {
    expect(itemsOf(`- ${line}\n`).map(bare)).toEqual([read]);
  });

  it("is written as it is read, on one line", () => {
    const whole = entry({ text: "Ask\nfirst. [see 2]", project: { name: "Quiz; [old]", id: "quizlab" }, isNew: true, suggestedBy: "the crewmate of QUIZ-3", why: "it [once]\nbroke" });
    const line = lineOf(whole);
    expect(line).toBe("Ask first. [see 2] [project: Quiz, (old) (quizlab); new; suggested by the crewmate of QUIZ-3: it (once) broke]");
    expect(itemsOf(`- ${line}`).map(bare)).toEqual([{ ...whole, text: "Ask first. [see 2]", project: { name: "Quiz, (old)", id: "quizlab" }, why: "it (once) broke" }]);
  });

  it("is not written when it would be read as something else", () => {
    expect(["", "Run it. [new]", "---", "[first mate only]"].map((text) => lineOf(entry({ text })))).toEqual([undefined, undefined, undefined, "[first mate only]"]);
  });
});

const BY_HAND = `---\ntitle: mine\n- not: a line\n---\r\n# Ours\r\n\r\nSome words\r\n- of a paragraph?\r\n\r\n\`\`\`\r\n- in code\r\n\`\`\`\r\n<!--\r\n- hidden\r\n-->\r\n* Wrapped over\r\n  two lines   [first mate only]\r\n\r\n  and a paragraph\r\n1. Numbered\r\ngoes on\r\n\r\n   \r\nLast words, no line end`;

describe("a list a person wrote", () => {
  it("has each item of it as a line, whatever its form, and nothing of what stands around", () => {
    expect(itemsOf(BY_HAND).map(({ text, mateOnly }) => [text, mateOnly])).toEqual([
      ["of a paragraph?", false],
      ["Wrapped over two lines [first mate only] and a paragraph", false],
      ["Numbered goes on", false],
    ]);
  });

  it("keeps every other character when lines come, change and go", () => {
    const added = withItem(BY_HAND, "One more");
    expect(added).toBe(BY_HAND.replace("goes on\r\n", "goes on\r\n- One more\r\n"));
    const [, wrapped] = itemsOf(added);
    const changed = withItems(added, wrapped ? [wrapped] : [], () => "Short");
    expect(changed).toBe(added.replace("* Wrapped over\r\n  two lines   [first mate only]\r\n\r\n  and a paragraph\r\n", "* Short\r\n"));
    expect(withItems(changed, itemsOf(changed).filter(({ text }) => text === "Short" || text === "One more"), () => null)).toBe(BY_HAND.replace("* Wrapped over\r\n  two lines   [first mate only]\r\n\r\n  and a paragraph\r\n", ""));
  });

  it("starts with its form explained and no line", () => {
    const first = firstText("Quiz");
    expect(itemsOf(first)).toEqual([]);
    expect(withItem(first, "Ask first.")).toBe(`${first}\n- Ask first.\n`);
    expect(withItem("- One", "Two")).toBe("- One\n- Two\n");
  });
});
