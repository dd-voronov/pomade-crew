// Follows the cards folder: a card file changed by anything but this backend reaches the index and the UI too.

import { CARD_FILE_END, type CardFiles, THREAD_FILE_END } from "./cardFiles.ts";
import type { CardIndex } from "./cardIndex.ts";
import { watchFolder } from "./watchFolder.ts";

/** Watches until `stop`; `changed` gets the paths of the card files whose card or thread is not what it was. */
export function watchCards(files: CardFiles, index: CardIndex, changed: (paths: string[]) => void): { stop(): void } {
  let everything = false;
  const cards = new Set<string>();
  const threads = new Set<string>();
  return watchFolder(files.folder, {
    heard(path) {
      if (path?.endsWith(CARD_FILE_END)) cards.add(path);
      else if (path?.endsWith(THREAD_FILE_END)) threads.add(`${path.slice(0, -THREAD_FILE_END.length)}${CARD_FILE_END}`);
      // A picture in a card's folder, or that folder: no card file changed.
      else if (path?.includes("/")) return false;
      // An owner's folder that came, went or was renamed, or an event that names nothing.
      else everything = true;
      return true;
    },
    read() {
      const paths = everything ? index.followAll() : [...cards].filter((path) => index.follow(path));
      const all = [...new Set([...paths, ...threads])];
      everything = false;
      cards.clear();
      threads.clear();
      if (all.length > 0) changed(all);
    },
  });
}
