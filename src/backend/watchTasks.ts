// Follows the tasks folder: a record changed by anything but this backend reaches the index too.

import { TASK_FILE } from "../tasks/record.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { watchFolder } from "./watchFolder.ts";

/** Watches until `stop`; `changed` gets the paths of the records that are not what they were. */
export function watchTasks(files: TaskFiles, index: TaskIndex, changed: (paths: string[]) => void): { stop(): void } {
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
      const all = everything ? index.followAll() : [...paths].filter((path) => index.follow(path));
      everything = false;
      paths.clear();
      if (all.length > 0) changed(all);
    },
  });
}
