import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { taskRecord } from "../tasks/record.fixture.ts";
import { TASK_FORMAT, taskFileText, taskFolderOf } from "../tasks/record.ts";
import { taskFiles } from "./taskFiles.ts";
import { openTaskIndex } from "./taskIndex.ts";
import { tempFolder } from "./tasks.fixture.ts";

function world() {
  const root = tempFolder();
  const files = taskFiles(join(root, "tasks"));
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(join(files.folder, path)), { recursive: true });
    writeFileSync(join(files.folder, path), text);
  };
  const open = () => {
    const index = openTaskIndex(join(root, "index.sqlite"), files);
    onTestFinished(() => index.close());
    return index;
  };
  return { files, write, open };
}

const good = taskRecord();
const newer = taskRecord({ id: "00000002", key: "QUIZ-2", seq: 2 });
const broken = taskRecord({ id: "00000003", key: "QUIZ-3", seq: 3 });

it("is made of every record: a good one, a newer one and a broken one are rows; a temporary file and a folder with no record are none", () => {
  const { files, write, open } = world();
  files.put(good);
  write(`${taskFolderOf(newer)}/task.json`, JSON.stringify({ ...newer, format: TASK_FORMAT + 1, status: { of: "another shape" } }));
  write(`${taskFolderOf(broken)}/task.json`, taskFileText(broken).slice(0, 80));
  write("project-quizlab/notes/task.json", taskFileText(good));
  write("project-quizlab/QUIZ-4-00000004/task.json.tmp", taskFileText(good));
  write("project-quizlab/QUIZ-5-00000005/brief.md", "Words");
  const { count, tasks } = open().list({});
  expect(count).toBe(4);
  const byKey = Object.fromEntries(tasks.map((row) => [row.key, row]));
  expect(byKey["QUIZ-1"]).toMatchObject({ status: "ok", id: good.id, projectId: "quizlab", title: good.title, state: "active", tabId: "tab-2", sessionId: "c-1", branch: good.branch });
  expect(byKey["QUIZ-2"]).toMatchObject({ status: "newer", id: newer.id, reason: expect.stringContaining(`format ${TASK_FORMAT + 1}`) });
  expect(byKey["QUIZ-3"]).toMatchObject({ status: "broken", id: broken.id, reason: "It is not JSON." });
  expect(byKey.notes).toMatchObject({ status: "broken", reason: expect.stringContaining("is not where a task goes") });
});

it("follows a record that is written, changed and removed", () => {
  const { files, write, open } = world();
  const index = open();
  const path = `${taskFolderOf(good)}/task.json`;
  files.put(good);
  expect(index.follow(path)).toBe(true);
  expect(index.follow(path)).toBe(false);
  files.put({ ...good, status: "done", closedAt: good.createdAt + 1 });
  expect(index.followAll()).toEqual([path]);
  expect(index.list({ state: "active" }).count).toBe(0);
  write(path, "{");
  index.follow(path);
  // A file in no known state is in every answer.
  expect(index.list({ state: "active" }).tasks).toMatchObject([{ status: "broken" }]);
  rmSync(join(files.folder, taskFolderOf(good)), { recursive: true });
  expect(index.followAll()).toEqual([path]);
  expect(index.list({}).count).toBe(0);
});

it("finds a task by its key in any case or its id, and both of a key given twice", () => {
  const { files, open } = world();
  files.put(good);
  files.put(taskRecord({ id: "ffffffff" }));
  files.put(taskRecord({ id: "11111111", projectId: "bakery" }));
  const index = open();
  expect(index.named("quiz-1")).toHaveLength(3);
  expect(index.named("QUIZ-1", "quizlab").map(({ id }) => id)).toEqual([good.id, "ffffffff"]);
  expect(index.named("FFFFFFFF").map(({ id }) => id)).toEqual(["ffffffff"]);
  expect(index.named("")).toEqual([]);
  expect(index.list({ projectId: "bakery" }).count).toBe(1);
  expect(index.list({ limit: 2 })).toMatchObject({ count: 3, tasks: [{}, {}] });
});
