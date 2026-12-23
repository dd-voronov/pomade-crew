// When an agent that was held or cut off goes on by itself, as after the Owner's words in its terminal: once its tab has
// been at work for a while without a break. An agent whose session is resumed may look at work for a moment and do
// nothing, and what held it must outlast that, or nobody would send it on.

export type LastingWork = {
  /** What an agent's tab says now, for one that is held or cut off. */
  seen(id: string, isAtWork: boolean): void;
  stop(): void;
};

export const WORK_LASTS_MS = 5000;

export function lastingWork(goesOn: (id: string) => void, ms = WORK_LASTS_MS): LastingWork {
  const timers = new Map<string, NodeJS.Timeout>();
  const forget = (id: string): void => {
    clearTimeout(timers.get(id));
    timers.delete(id);
  };
  let stopped = false;
  return {
    seen(id, isAtWork) {
      if (!isAtWork) return forget(id);
      if (stopped || timers.has(id)) return;
      timers.set(
        id,
        setTimeout(() => {
          timers.delete(id);
          goesOn(id);
        }, ms),
      );
    },
    stop() {
      stopped = true;
      for (const id of [...timers.keys()]) forget(id);
    },
  };
}
