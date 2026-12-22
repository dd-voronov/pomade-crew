// Tells that tasks changed, a burst at once. Whoever hears it reads the tasks again, so it is told once the write that
// made it is in the index.

import type { TasksChanged } from "../tasks/api.ts";
import { TASK_FILE, taskFolderOf, taskPlaceOf } from "../tasks/record.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { projectIdOf } from "./taskIndex.ts";

const SETTLE_MS = 50;

export type TaskChanges = {
  /** The task in this folder is not what it was. */
  note(folder: string): void;
  /** The same files, with every write of a record and of what happened noted. */
  noting(files: TaskFiles): TaskFiles;
  stop(): void;
};

export function taskChanges(tell: (change: TasksChanged) => void): TaskChanges {
  const noted = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const note = (folder: string): void => {
    noted.add(folder);
    timer ??= setTimeout(() => {
      timer = undefined;
      const tasks = [...noted].map((each) => ({ path: `${each}/${TASK_FILE}`, id: taskPlaceOf(each)?.id ?? "", projectId: projectIdOf(each.split("/")[0] ?? "") }));
      noted.clear();
      tell({ tasks });
    }, SETTLE_MS);
  };
  return {
    note,
    noting: (files) => ({
      ...files,
      put(task) {
        files.put(task);
        note(taskFolderOf(task));
      },
      addEvent(folder, event) {
        files.addEvent(folder, event);
        note(folder);
      },
    }),
    stop: () => clearTimeout(timer),
  };
}
