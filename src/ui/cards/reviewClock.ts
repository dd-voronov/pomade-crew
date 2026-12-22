// Counts the time a card is in front of the Owner: it is on the screen, Pomade's window is in front, and the Owner did
// something in the last five minutes. No screen here and no clock of its own: whoever holds one tells it what happened.
//
// Pomade tells no frame whether its window is in front. The keyboard in one of Crew's frames says that it is, and so does
// whatever the Owner does on the card; the keyboard leaving says that it may not be, until they do something again.

import type { ReviewSpan } from "../../cards/times";

const IDLE_MS = 5 * 60_000;
/** How often a span that goes on is told of. A frame whose tab is closed says nothing more, so this much is lost at most. */
const TELL_MS = 5000;
/** A longer time between two looks, and the Mac slept. */
const ASLEEP_MS = 30_000;

export type ReviewClock = {
  /** The Owner did something on the card. */
  acted(at: number): void;
  /** Called every second or so: whether the card is on the screen, and the keyboard in a frame of Crew's. */
  look(at: number, now: { shown: boolean; focused: boolean }): void;
  /** The card goes from the frame. */
  end(at: number): void;
};

/** `tell` gets each span whole while it goes on and once more, with `over`, at its end. */
export function reviewClock(tell: (span: ReviewSpan, over: boolean) => void): ReviewClock {
  let shown = false;
  let focused = false;
  /** Whether Pomade's window is in front, as far as is known. */
  let inFront = false;
  let actedAt = -Infinity;
  let lookedAt: number | undefined;
  let from: number | undefined;
  let toldAt = 0;

  const close = (at: number): void => {
    if (from !== undefined) tell({ from, to: Math.max(from, at) }, true);
    from = undefined;
  };
  const settle = (at: number): void => {
    const idleAt = actedAt + IDLE_MS;
    if (from !== undefined && lookedAt !== undefined && at - lookedAt > ASLEEP_MS) close(Math.min(lookedAt, idleAt));
    lookedAt = at;
    if (!shown || !inFront || at >= idleAt) return close(Math.min(at, idleAt));
    if (from !== undefined && at - toldAt < TELL_MS) return;
    from ??= at;
    toldAt = at;
    tell({ from, to: at }, false);
  };

  return {
    acted(at) {
      // What the time since the last look counts as does not depend on this.
      settle(at);
      actedAt = at;
      inFront = true;
      settle(at);
    },
    look(at, now) {
      // The card came to the screen, or the keyboard to Crew: the Owner did that.
      const isTheirs = (now.shown && !shown) || (now.focused && !focused);
      if (focused && !now.focused) inFront = false;
      if (isTheirs) {
        settle(at);
        actedAt = at;
        inFront = true;
      }
      ({ shown, focused } = now);
      settle(at);
    },
    end: close,
  };
}
