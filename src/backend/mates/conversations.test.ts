import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { conversations, saidIn } from "./conversations.ts";

const claude = (fields: Record<string, unknown>): string => JSON.stringify({ type: "user", timestamp: "2026-12-20T09:00:00.000Z", ...fields });
const texts = (line: string) => saidIn(line).map(({ by, text }) => ({ by, text }));

describe("what a line of a transcript says", () => {
  it("parts a turn of Crew's by whose words it has, without the facts", () => {
    const turn = "[fm-op] context (not the user)\nas_of: today\n\n[fm-op] news\n\nQUIZ-1 is ready.\n> [captain] message:1\n\n[captain] message:ab12\n\nMerge it.\n\n[captain] answer\n\nYes";
    expect(texts(claude({ message: { role: "user", content: `<pasted_content id="1">\n${turn}\n</pasted_content>` } }))).toEqual([
      { by: "crew", text: "QUIZ-1 is ready.\n> [captain] message:1" },
      { by: "owner", text: "Merge it." },
      { by: "owner", text: "Yes" },
    ]);
  });

  it("takes what was typed into the terminal, and the Group Leader's words, of Claude Code and of Codex", () => {
    expect(texts(claude({ message: { role: "user", content: "Hello" } }))).toEqual([{ by: "owner", text: "Hello" }]);
    const codex = (role: string, type: string, text: string) => JSON.stringify({ type: "response_item", payload: { type: "message", role, content: [{ type, text }] } });
    expect(texts(codex("user", "input_text", "Hello"))).toEqual([{ by: "owner", text: "Hello" }]);
    expect(texts(codex("assistant", "output_text", "Good day."))).toEqual([{ by: "mate", text: "Good day." }]);
    expect(texts(codex("user", "input_text", "<environment_context>x</environment_context>"))).toEqual([]);
  });

  it.each([
    ["a tool's result", claude({ message: { role: "user", content: [{ type: "tool_result", content: "x" }] } })],
    ["a fold's summary", claude({ isCompactSummary: true, message: { role: "user", content: "x" } })],
    ["a subagent's turn", claude({ isSidechain: true, message: { role: "user", content: "x" } })],
    ["a command", claude({ message: { role: "user", content: "<command-name>/compact</command-name>" } })],
    ["a cut line", '{"type":"us'],
    ["another record", JSON.stringify({ type: "system" })],
  ])("leaves out %s", (_what, line) => expect(saidIn(line)).toEqual([]));

  it("leaves out Claude Code's filler for a cut turn, and neither its failures nor the Group Leader's own such words", () => {
    const says = (model: string, text: string) => claude({ type: "assistant", message: { role: "assistant", model, content: [{ type: "text", text }] } });
    expect(saidIn(says("<synthetic>", "No response requested."))).toEqual([]);
    expect(texts(says("<synthetic>", "API Error: 429"))).toEqual([{ by: "mate", text: "API Error: 429" }]);
    expect(texts(says("claude-opus-5-6", "No response requested."))).toEqual([{ by: "mate", text: "No response requested." }]);
  });
});

describe("the past conversations of a group", () => {
  it("are listed the last ended first, without the one that goes on and without another's file", () => {
    const workspace = tempFolder();
    const kept = conversations(workspace);
    const ended = (sessionId: string, endedAt: number, text: string) => ({ sessionId, group: "Study", endedAt, said: [{ by: "owner" as const, at: undefined, text }] });
    expect(kept.list("g-1", undefined)).toEqual([]);
    kept.keep("g-1", ended("a-1", 1000, 'Say "yes": now\nor never'));
    kept.keep("g-1", ended("b-2", 2000, "Later"));
    kept.keep("g-1", ended("b-2", 3000, "Later still"));
    kept.keep("g-2", ended("c-3", 4000, "Another group's"));
    const list = kept.list("g-1", undefined);
    expect(list.map(({ about }) => about)).toEqual(["Later still", 'Say "yes": now or never']);
    writeFileSync(join(workspace, dirname(list[0]?.path ?? ""), "mine.md"), "# A note\n");
    mkdirSync(join(workspace, dirname(list[0]?.path ?? ""), "more"));
    expect(kept.list("g-1", "b-2").map(({ endedAt }) => endedAt)).toEqual([1000]);
    expect(kept.sessions("g-1").sort()).toEqual(["a-1", "b-2"]);
  });
});
