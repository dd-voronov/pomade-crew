// Raises a put-off card again: the same card under its own id, with its body and buttons, as its next
// revision, so the answer that put it off stays in the thread. When is read from the card files through the
// index, so a restart forgets nothing, and what came while Crew was not running, a time or the close of a task,
// raises its card at the start.

import { type CardPlace, cardPaths } from "pomade-kit/cards";

import type { CardsChanged } from "../cards/api.ts";
import { comesBackAfter, comesBackAt } from "../cards/putOff.ts";
import type { CardStore } from "./emitCard.ts";

export type PutOffs = {
  /** Cards changed, or a task closed: raises what is due, and waits for the next. */
  follow(): void;
  stop(): void;
};

export type PutOffsOptions = {
  store: Pick<CardStore, "files" | "index">;
  /** Whether the task a card waits for has closed, or is gone. */
  taskClosed: (id: string) => boolean;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  now?: () => number;
};

/** The longest wait between two looks at the clock: a timer may stand still while the Mac sleeps. */
const LOOK_MS = 60_000;

export function putOffs({ store: { files, index }, taskClosed, changed, say, now = Date.now }: PutOffsOptions): PutOffs {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  /** Whether the card is open again. A file that is not what the index says is left to the next look. */
  const raise = (place: CardPlace): boolean => {
    try {
      const read = files.read(place);
      if (read.status !== "ok" || (comesBackAt(read.saved) ?? comesBackAfter(read.saved)) === undefined) return false;
      const { format, owner, relatedProjects, session, revision, card } = read.saved;
      const raised = files.put({ format, owner, relatedProjects, session, revision: revision + 1, revisedAt: now(), card, state: "open" });
      if (raised.ok) index.follow(cardPaths(place).card);
      else say(`${place.cardId} could not be raised again: ${raised.message}`);
      return raised.ok;
    } catch (error) {
      say(`${place.cardId} could not be raised again: ${String(error)}`);
      return false;
    }
  };

  const follow = (): void => {
    if (stopped) return;
    clearTimeout(timer);
    const waiting = index.putOffs();
    const back = waiting.filter(({ at }) => at <= now()).filter(({ place }) => raise(place));
    const next = waiting.find(({ at }) => at > now());
    // One that could not be raised is tried at the next look.
    if (waiting.length > back.length) timer = setTimeout(follow, Math.min(next ? next.at - now() : LOOK_MS, LOOK_MS));
    const raised = [...back, ...index.putOffsUntilClosed().filter(({ task, place }) => taskClosed(task) && raise(place))];
    if (raised.length > 0) changed({ cards: raised.map(({ place: { owner, cardId } }) => ({ cardId, owner })) });
  };

  return {
    follow,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
