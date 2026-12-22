import { expect, it, vi } from "vitest";

import type { TasksChanged } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { taskFolderOf } from "../tasks/record.ts";
import { taskChanges } from "./taskChanges.ts";
import { taskWorld } from "./tasks.fixture.ts";

it("tells a burst of changes at once, each task once, by the place its file is in", async () => {
  const { files } = await taskWorld();
  const tell = vi.fn<(change: TasksChanged) => void>();
  const changes = taskChanges(tell);
  const noting = changes.noting(files);
  const task = taskRecord();
  const folder = taskFolderOf(task);
  noting.put(task);
  noting.addEvent(folder, { at: NOW, kind: "paused" });
  changes.note(folder);
  expect(files.history(folder)).toHaveLength(1);
  expect(tell).not.toHaveBeenCalled();
  await expect.poll(() => tell.mock.calls).toEqual([[{ tasks: [{ path: `${folder}/task.json`, id: task.id, projectId: task.projectId }] }]]);
  noting.addEvent(folder, { at: NOW, kind: "continued" });
  await expect.poll(() => tell.mock.calls).toHaveLength(2);
  noting.addEvent(folder, { at: NOW, kind: "stopped" });
  changes.stop();
  await new Promise((done) => setTimeout(done, 100));
  expect(tell).toHaveBeenCalledTimes(2);
});
