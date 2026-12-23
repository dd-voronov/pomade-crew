import type { HostBrowserPages } from "@core/browser/hostPages";
import type { EngineBrowsers } from "../../../src/engine/browsers";

/**
 * Crew's pages as the core's host has them. What Crew says of them is heard
 * once the core is up, inside it: a wake that came earlier finds its card.
 */
export function crewPages(
  browsers: EngineBrowsers,
  inCore: <T>(work: () => T) => T,
): { pages: HostBrowserPages; up: () => void } {
  let attach: (() => void) | undefined;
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
            changed: (...now) => inCore(() => news.changed(...now)),
            returned: (...back) => inCore(() => news.returned(...back)),
            slotFree: (...free) => inCore(() => news.slotFree(...free)),
            unanswered: (...page) => inCore(() => news.unanswered(...page)),
            isOpen: (task) => inCore(() => news.isOpen(task)),
          });
      },
    },
    up: () => attach?.(),
  };
}
