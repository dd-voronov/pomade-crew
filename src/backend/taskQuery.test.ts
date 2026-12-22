import { expect, it } from "vitest";

import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { putTask, taskWorld } from "./tasks.fixture.ts";
import { queryTasks } from "./taskQuery.ts";

async function asked(): Promise<(params: object, projectId?: string) => string> {
  const world = await taskWorld();
  const folder = putTask(world, taskRecord({ waitsOn: ["00000002"] }));
  putTask(world, taskRecord({ id: "00000002", key: "QUIZ-2", seq: 2, title: "Mute the tick", status: "open", discoveredFrom: "0a1b2c3d", createdAt: NOW + 1 }));
  putTask(world, taskRecord({ id: "00000003", key: "BAKE-1", projectId: "bakery", title: "Bake bread", status: "done", closedAt: NOW }));
  world.files.putText(folder, "brief.md", "The brief. ".repeat(200));
  world.files.addEvent(folder, { at: NOW, kind: "report", text: "The timer works.", summary: "It works.", file: "report-1.md", declared: { needsFirstmate: "Merge it." } });
  return (params, projectId) => {
    const answer = queryTasks(world, params, projectId);
    return answer.status === "answered" ? answer.text : answer.status === "refused" ? `refused: ${answer.refusal}` : `invalid: ${answer.message}`;
  };
}

const rows = (text: string): { key: string }[] => JSON.parse(text.slice(text.indexOf("\n[") + 1)) as { key: string }[];

it("lists tasks by filters, each with its few fields", async () => {
  const ask = await asked();
  const keys = (params: object): string[] => rows(ask(params)).map(({ key }) => key);
  expect(keys({})).toEqual(["QUIZ-2", "QUIZ-1", "BAKE-1"]);
  expect(ask({ limit: 1 })).toMatch(/^1 of 3 matching tasks:\n/);
  expect(rows(ask({ status: "active" }))).toEqual([{ key: "QUIZ-1", status: "active", title: "Add a timer", waiting: "waits on QUIZ-2" }]);
  expect(keys({ status: "live", project: "quiz" })).toEqual(["QUIZ-2", "QUIZ-1"]);
  expect(keys({ status: "closed" })).toEqual(["BAKE-1"]);
  expect(keys({ text: "MUTE" })).toEqual(["QUIZ-2"]);
  expect(ask({ text: "a door" })).toBe("No tasks match.");
});

it("reads one task by key, its long fields a read away", async () => {
  const ask = await asked();
  const [row] = rows(ask({ key: "quiz-1" }, "quizlab"));
  expect(row).toMatchObject({ key: "QUIZ-1", blocked_by: ["QUIZ-2"], follow_ups: "1 open of 1: QUIZ-2", outcome: "The timer works.", outcome_summary: "It works." });
  expect(row).not.toHaveProperty("brief");
  expect(ask({ key: "QUIZ-1" })).toContain("brief as text, 2200 characters");
  expect(ask({ key: "QUIZ-1", field: "brief", offset: 2190 })).toMatch(/^field brief as text, offset 2190, nextOffset none, length 2200\n/);
  expect(ask({ key: "QUIZ-1", field: "reports" })).toContain('"needs_firstmate":"Merge it."');
  expect(ask({ key: "QUIZ-1", field: "timeline" })).toContain('"kind":"report"');
  expect(rows(ask({ key: "QUIZ-2" }))[0]).toMatchObject({ blocks: ["QUIZ-1"], discovered_from: ["QUIZ-1"] });
  expect(ask({ key: "ZZ-1" })).toBe("No tasks match.");
});

it("refuses fields that do not go together", async () => {
  const ask = await asked();
  expect(ask({ field: "brief" })).toBe("refused: field and offset apply only with a key.");
  expect(ask({ key: "QUIZ-1", offset: 5 })).toBe("refused: offset applies only with a field.");
  expect(ask({ limit: 500 })).toBe("invalid: tasks refused: limit must be at most 100");
  expect(ask({ card: "x" })).toBe("invalid: tasks refused: card is no field of the call");
});
