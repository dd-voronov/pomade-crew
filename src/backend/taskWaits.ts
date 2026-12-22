// Which tasks wait on which: a task's `waitsOn` names them by id, and each counts until it has closed.

import type { TaskRecord } from "../tasks/record.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

export const isOpen = ({ status }: Pick<TaskRecord, "status">): boolean => status === "open" || status === "active";

/** Every task that can be read. */
export const allTasks = (files: TaskFiles, index: TaskIndex): TaskRecord[] =>
  index.list({}).tasks.flatMap((row) => {
    const read = files.read(folderOfPath(row.path));
    return read.status === "ok" ? [read.task] : [];
  });

/** The task of this id, when its file can be read. */
export const taskOfId = (files: TaskFiles, index: TaskIndex, id: string): TaskRecord | undefined => {
  const row = index.named(id).find((each) => each.id === id);
  const read = row && files.read(folderOfPath(row.path));
  return read?.status === "ok" ? read.task : undefined;
};

/** The tasks this one waits on that have not closed. */
export const openWaits = (files: TaskFiles, index: TaskIndex, { waitsOn = [] }: Pick<TaskRecord, "waitsOn">): TaskRecord[] =>
  waitsOn.flatMap((id) => taskOfId(files, index, id) ?? []).filter(isOpen);

/** The tasks a start of this one waits on: work that was dropped never did what it waits for. */
export const startWaits = (files: TaskFiles, index: TaskIndex, { waitsOn = [] }: Pick<TaskRecord, "waitsOn">): TaskRecord[] =>
  waitsOn.flatMap((id) => taskOfId(files, index, id) ?? []).filter(({ status }) => status !== "done");

/** The tasks at work that wait on this one. */
export const waitersOf = (files: TaskFiles, index: TaskIndex, { id }: Pick<TaskRecord, "id">): TaskRecord[] =>
  allTasks(files, index).filter((task) => task.status === "active" && task.waitsOn?.includes(id));

/** The circle a wait of `task` on `target` would close, from the task round to itself; undefined when it closes none. */
export function waitCircle(files: TaskFiles, index: TaskIndex, task: TaskRecord, target: TaskRecord): TaskRecord[] | undefined {
  const seen = new Set<string>();
  const from = (at: TaskRecord): TaskRecord[] | undefined => {
    if (at.id === task.id) return [at];
    if (seen.has(at.id)) return undefined;
    seen.add(at.id);
    for (const next of openWaits(files, index, at)) {
      const rest = from(next);
      if (rest) return [at, ...rest];
    }
    return undefined;
  };
  const path = from(target);
  return path && [task, ...path];
}
