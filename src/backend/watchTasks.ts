// Follows the tasks folder: a record changed by anything but this backend reaches the index too.

import { TASK_FILE } from "../tasks/record.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { watchFolder } from "./watchFolder.ts";

export function watchTasks(files: TaskFiles, index: TaskIndex): { stop(): void } {
  let everything = false;
  const paths = new Set<string>();
  return watchFolder(files.folder, {
    heard(path) {
      if (path?.endsWith(`/${TASK_FILE}`)) paths.add(path);
      // A task's own files: its record is not among them.
      else if (path !== null && path.split("/").length > 2) return false;
      // A folder that came, went or was renamed, or an event that names nothing.
      else everything = true;
      return true;
    },
    read() {
      if (everything) index.followAll();
      else for (const path of paths) index.follow(path);
      everything = false;
      paths.clear();
    },
  });
}
