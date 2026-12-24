import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import type { TaskRecord } from "../storage/taskRecords";
import { CrewTranscripts } from "./crewTranscript";

/** The calls of a session as a person reads them: the tool, what the call was about, and the words beside it. */
function readings(calls: readonly [name: string, input: Record<string, unknown>][]): string[][] {
  const root = scratchDir("crew-own-tool-lines-");
  mkdirSync(join(root, "t1", "sessions"), { recursive: true });
  const lines = calls.map(([name, input], index) => ({
    type: "assistant",
    sessionId: "5a1d2c3e-0f00-4bcd-8e11-2a6f0c9d7b10",
    isSidechain: false,
    uuid: `a${index}`,
    timestamp: new Date(Date.UTC(2026, 9, 9, 10, 0, index)).toISOString(),
    message: {
      id: `m${index}`,
      role: "assistant",
      content: [{ type: "tool_use", id: `c${index}`, name, input }],
    },
  }));
  writeFileSync(
    join(root, "t1", "sessions", "5a1d2c3e-0f00-4bcd-8e11-2a6f0c9d7b10.jsonl"),
    lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
  );
  const transcripts = new CrewTranscripts({ recordDirOf: (id) => join(root, id, "sessions") });
  return transcripts
    .of({ id: "t1", worktreeDir: "/work/quiz" } as TaskRecord, [], false)
    .lines.flatMap((line) =>
      line.kind === "tool" ? [[line.name, line.target, line.reading]] : [],
    );
}

it("says in plain words what a call of the app's own did, also where it names what it was about", () => {
  expect(
    readings([
      ["mcp__crew__spawn_crewmate", { title: "Play a sound" }],
      ["mcp__crew__settle_task", { task_id: "t2", mode: "discard" }],
      ["mcp__crew__close_card", { card_id: "sound" }],
      ["mcp__crew__tasks", { key: "QUIZ-3" }],
      ["mcp__crew__app_command", { command: "pomade-crew-change check" }],
      ["Bash", { command: "pomade-crew-change check", description: "See whether the checks pass" }],
    ]),
  ).toEqual([
    ["spawn_crewmate", "", "Started a crewmate"],
    ["settle_task", "", "Discarded a task's work"],
    ["close_card", "sound", "Took a card down"],
    ["tasks", "QUIZ-3", "Looked at the tasks"],
    ["check_change", "pomade-crew-change check", "Looked at its checks and reviews"],
    ["check_change", "pomade-crew-change check", "See whether the checks pass"],
  ]);
});

it("says so of the client's own tools too, and names a tool it has no words for", () => {
  expect(
    readings([
      ["ToolSearch", { query: "select:Monitor" }],
      ["Skill", { skill: "quiz" }],
      ["Read", { file_path: "/work/quiz/a.ts" }],
      ["Sundial", {}],
    ]),
  ).toEqual([
    ["ToolSearch", "", "Looked up its tools"],
    ["Skill", "", "Loaded a skill"],
    ["Read", "a.ts", ""],
    ["Sundial", "", "Used Sundial"],
  ]);
});
