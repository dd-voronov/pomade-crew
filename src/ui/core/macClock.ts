// How the Owner's Mac shows a time of day, for every time on the page. Crew's backend is asked when the page opens, when
// it comes to the front and when the backend starts, and tells of a change.

import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useSyncExternalStore } from "react";

import { APP_ID } from "../../app";
import { CLOCK_CHANGED, CLOCK_METHODS, type HourCycle, type MacClock, usualHours } from "../../clock";
import { isSilent } from "./backend";
import { onBackendStart } from "./backendStarts";

const ASK_AGAIN_MS = 1000;

let hours: HourCycle = usualHours();
const listeners = new Set<() => void>();

export const macHours = (): HourCycle => hours;
export function setMacHours(next: HourCycle): void {
  if (next === hours) return;
  hours = next;
  for (const each of listeners) each();
}
const listen = (hear: () => void): (() => void) => {
  listeners.add(hear);
  return () => void listeners.delete(hear);
};
/** Draws the page again when the Mac shows its times another way. */
export const useMacHours = (): HourCycle => useSyncExternalStore(listen, macHours);

/** For as long as the page stands. */
export function followMacClock(host: HostClient): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ask = (): void => {
    clearTimeout(timer);
    host.apps.call<JsonValue>(APP_ID, CLOCK_METHODS.read).then(
      (said) => setMacHours((said as MacClock).hours),
      (error: unknown) => {
        if (isSilent(error)) timer = setTimeout(ask, ASK_AGAIN_MS);
        else console.error("Crew: how the Mac shows the time could not be read", error);
      },
    );
  };
  onBackendStart(host, ask);
  host.events.subscribe(`${APP_ID}:${CLOCK_CHANGED}`, ask).catch((error: unknown) => console.error("Crew: changes of the Mac's clock are not heard", error));
  window.addEventListener("focus", ask);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ask());
  ask();
}
