// Follows the cards folder: a card file changed by anything but this backend (a sync, a person's editor, a
// restored copy) reaches the index and the UI too.

import { type FSWatcher, mkdirSync, watch } from "node:fs";

import { CARD_FILE_END, type CardFiles, THREAD_FILE_END } from "./cardFiles.ts";
import type { CardIndex } from "./cardIndex.ts";

/** A burst of file events is read once, this long after its first. */
const SETTLE_MS = 50;
/** How long to wait before watching again after the folder went away or the watch failed. */
const AGAIN_MS = 1000;

/** Watches until `stop`; `changed` gets the paths of the card files whose card or thread is not what it was. */
export function watchCards(files: CardFiles, index: CardIndex, changed: (paths: string[]) => void): { stop(): void } {
  let watcher: FSWatcher | undefined;
  let timer: NodeJS.Timeout | undefined;
  let again: NodeJS.Timeout | undefined;
  let stopped = false;
  let everything = false;
  const cards = new Set<string>();
  const threads = new Set<string>();

  const read = (): void => {
    timer = undefined;
    const paths = everything ? index.followAll() : [...cards].filter((path) => index.follow(path));
    const all = [...new Set([...paths, ...threads])];
    everything = false;
    cards.clear();
    threads.clear();
    if (all.length > 0) changed(all);
  };
  const heard = (path: string | null): void => {
    if (path?.endsWith(".tmp")) return;
    if (path?.endsWith(CARD_FILE_END)) cards.add(path);
    else if (path?.endsWith(THREAD_FILE_END)) threads.add(`${path.slice(0, -THREAD_FILE_END.length)}${CARD_FILE_END}`);
    // A picture in a card's folder, or that folder: no card file changed.
    else if (path?.includes("/")) return;
    // An owner's folder that came, went or was renamed, or an event that names nothing.
    else everything = true;
    timer ??= setTimeout(read, SETTLE_MS);
  };
  const start = (): void => {
    again = undefined;
    if (stopped) return;
    try {
      mkdirSync(files.folder, { recursive: true });
      watcher = watch(files.folder, { recursive: true }, (_event, path) => heard(path));
      watcher.on("error", () => {
        watcher?.close();
        again ??= setTimeout(start, AGAIN_MS);
      });
    } catch {
      again = setTimeout(start, AGAIN_MS);
    }
    // What changed while nothing watched.
    heard(null);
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
