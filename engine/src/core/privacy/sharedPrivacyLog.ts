import { AsyncResource } from "node:async_hooks";
import type { PrivacyLogRun } from "./appDataWatch";

type Heard = Parameters<PrivacyLogRun>[0];

/** The readers that run in this process, by their program. */
const running = new Map<string, { hearing: Set<Heard>; stop: () => void }>();

/**
 * One log reader for every core of the process: it reads the whole Mac's
 * log, which is the same for each. It starts with the first that listens and
 * stops with the last; when it ends by itself each of them hears so.
 */
export function sharedPrivacyLog(program: string, run: PrivacyLogRun): PrivacyLogRun {
  return ({ line, ended }) => {
    // A line comes from the reader another core may have started: each hears it as its own (`OwnCore`).
    const heard: Heard = { line: AsyncResource.bind(line), ended: AsyncResource.bind(ended) };
    let reader = running.get(program);
    if (reader) reader.hearing.add(heard);
    else {
      const hearing = new Set([heard]);
      const first = { hearing, stop: () => {} };
      running.set(program, first);
      const over = (): void => {
        if (running.get(program) === first) running.delete(program);
      };
      const { stop } = run({
        line: (text) => {
          for (const each of [...hearing]) each.line(text);
        },
        ended: () => {
          over();
          for (const each of [...hearing]) each.ended();
        },
      });
      first.stop = () => {
        over();
        stop();
      };
      reader = first;
    }
    const mine = reader;
    return {
      stop: () => {
        if (mine.hearing.delete(heard) && mine.hearing.size === 0) mine.stop();
      },
    };
  };
}
