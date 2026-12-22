import { describe, expect, it } from "vitest";

import { taskRecord } from "./record.fixture.ts";
import { parseTaskFile, TASK_FORMAT, taskFileText, taskFolderOf, taskPlaceOf } from "./record.ts";

const task = taskRecord();
const folder = taskFolderOf(task);
const read = (fields: object): ReturnType<typeof parseTaskFile> => parseTaskFile(JSON.stringify({ ...task, ...fields }), folder);

describe("a task's file", () => {
  it("reads back as written, with the fields a later version adds", () => {
    expect(parseTaskFile(taskFileText(task), folder)).toEqual({ status: "ok", task });
    const later = read({ progress: "half", crewmate: { ...task.crewmate, mood: "good" } });
    expect(later).toMatchObject({ status: "ok", task: { progress: "half", crewmate: { mood: "good" } } });
    expect(later.status === "ok" && JSON.parse(taskFileText(later.task))).toMatchObject({ progress: "half" });
  });

  it.each([
    ["a newer format", { format: TASK_FORMAT + 1, title: 7 }, { status: "newer", format: TASK_FORMAT + 1 }],
    ["no format", { format: undefined }, { status: "broken", reason: "It names no format." }],
    ["a state there is not", { status: "asleep" }, { status: "broken" }],
    ["a level there is not", { level: "extreme" }, { status: "broken" }],
    ["no intent", { intent: undefined }, { status: "broken" }],
    ["another task's id", { id: "ffffffff" }, { status: "broken", reason: expect.stringContaining("its folder names another") }],
  ])("tells %s", (_what, fields, expected) => {
    expect(read(fields)).toMatchObject(expected);
  });
});

it.each([
  ["project-quizlab/QUIZ-12-0a1b2c3d", { owner: "project-quizlab", key: "QUIZ-12", prefix: "QUIZ", seq: 12, id: "0a1b2c3d" }],
  ["project-quizlab/QUIZ-0-0a1b2c3d", undefined],
  ["project-quizlab/notes", undefined],
  ["QUIZ-1-0a1b2c3d", undefined],
])("takes the folder %s apart", (name, place) => {
  expect(taskPlaceOf(name)).toEqual(place && { folder: name, ...place });
});
