// The Mac's way to show a time, as Crew's backend tells it, for a scripted backend: a spec never follows the Mac it runs on.

import type { ApiHandler } from "pomade-kit/sdk";

import { CLOCK_METHODS, type MacClock } from "../../src/clock";

export type StageClock = MacClock & { handlers: Record<string, ApiHandler> };

export function stageClock(): StageClock {
  const clock: StageClock = { hours: "h12", handlers: { [CLOCK_METHODS.read]: () => Promise.resolve({ hours: clock.hours }) } };
  return clock;
}
