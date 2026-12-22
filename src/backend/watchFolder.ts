// Follows a folder of files another program may change too (a sync, a person's editor, a restored copy).

import { type FSWatcher, mkdirSync, watch } from "node:fs";

/** A burst of file events is read once, this long after its first. */
const SETTLE_MS = 50;
/** How long to wait before watching again after the folder went away or the watch failed. */
const AGAIN_MS = 1000;

/**
 * Watches until `stop`. `heard` takes the path of each event, relative to the folder, and says whether it
 * matters; null stands for events that name nothing and for what changed while nothing watched. `read` runs
 * once after a burst with one that matters.
 */
export function watchFolder(folder: string, { heard, read }: { heard: (path: string | null) => boolean; read: () => void }): { stop(): void } {
  let watcher: FSWatcher | undefined;
  let timer: NodeJS.Timeout | undefined;
  let again: NodeJS.Timeout | undefined;
  let stopped = false;

  const hear = (path: string | null): void => {
    if (path?.endsWith(".tmp") || !heard(path)) return;
    timer ??= setTimeout(() => {
      timer = undefined;
      read();
    }, SETTLE_MS);
  };
  const start = (): void => {
    again = undefined;
    if (stopped) return;
    try {
      mkdirSync(folder, { recursive: true });
      watcher = watch(folder, { recursive: true }, (_event, path) => hear(path));
      watcher.on("error", () => {
        watcher?.close();
        again ??= setTimeout(start, AGAIN_MS);
      });
    } catch {
      again = setTimeout(start, AGAIN_MS);
    }
    hear(null);
  };
  start();
  return {
    stop() {
      stopped = true;
      watcher?.close();
      clearTimeout(timer);
      clearTimeout(again);
    },
  };
}
