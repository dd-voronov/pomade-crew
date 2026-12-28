// Work that goes one piece after the other, beside that of another lane. It is looked for whenever somebody says that
// there may be some, and stands still while no run of a model is possible.

export type Lane = {
  /** There may be something to do. */
  look: () => void;
  /** Why nothing can be done now. */
  hindrance: () => string | undefined;
};

export type LaneOptions = {
  /** Goes on until nothing is left, or no run is possible: why. */
  round: () => Promise<string | undefined>;
  signal: AbortSignal;
  changed: () => void;
  say: (words: string) => void;
};

export function laneOf({ round, signal, changed, say }: LaneOptions): Lane {
  const hasStopped = (): boolean => signal.aborted;
  let hindrance: string | undefined;
  let working: Promise<void> | undefined;
  let isDue = false;
  const work = async (): Promise<void> => {
    while (isDue && !hasStopped()) {
      isDue = false;
      const why = await round();
      if (hasStopped() || why === hindrance) continue;
      hindrance = why;
      changed();
    }
  };
  const look = (): void => {
    if (hasStopped()) return;
    isDue = true;
    working ??= work()
      .catch((error: unknown) => {
        // Pomade is away, or the record could not be written: all of it is as it was, and is tried again.
        say(`the First Mate stopped short: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        working = undefined;
        // Asked for after the last round began to end.
        if (isDue && !hasStopped()) setTimeout(look, 0);
      });
  };
  return { look, hindrance: () => hindrance };
}
