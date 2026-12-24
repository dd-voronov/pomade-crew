import type { HostBrowserPages } from "@core/browser/hostPages";
import type { EngineBrowsers } from "../../../src/engine/browsers";

/**
 * Crew's pages as the core's host has them. What Crew says of them is heard
 * once the core is up, inside it: a wake that came earlier finds its card.
 * From `down` on each is refused, so Crew keeps the wake for the next start.
 */
export function crewPages(
  browsers: EngineBrowsers,
  inCore: <T>(work: () => T) => T,
): { pages: HostBrowserPages; up: () => void; down: () => void } {
  let attach: (() => void) | undefined;
  let ended = false;
  const hear = <T>(work: () => T): T => {
    if (ended) throw new Error("the engine ends");
    return inCore(work);
  };
  return {
    pages: {
      run: (task, op, input) => browsers.run(task, op, input),
      request: (task, ask) => browsers.request(task, ask),
      fact: (task) => browsers.fact(task),
      stands: (task, handle) => browsers.stands(task, handle),
      waits: (task) => browsers.waits(task),
      turn: (task, running) => browsers.turn(task, running),
      stop: (task) => browsers.stop(task),
      close: (task) => browsers.close(task),
      attach: (news) => {
        attach = () =>
          browsers.attach({
            changed: (...now) => hear(() => news.changed(...now)),
            returned: (...back) => hear(() => news.returned(...back)),
            slotFree: (...free) => hear(() => news.slotFree(...free)),
            unanswered: (...page) => hear(() => news.unanswered(...page)),
            isOpen: (task) => hear(() => news.isOpen(task)),
          });
      },
    },
    up: () => attach?.(),
    down: () => {
      ended = true;
    },
  };
}
