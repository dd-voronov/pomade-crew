// Crew's background part ends and starts again on its own, as when the crew's way of working is switched: the pages stay
// open and ask it again, so they show what is there now and lose nothing that was being written.

import type { HostClient } from "pomade-kit/sdk";

import { APP_ID } from "../../app";

/** Calls `hear` whenever Crew's background part has started; gives the end of it, and `heard` once none is missed. */
export function onBackendStart(host: HostClient, hear: () => void): { heard: Promise<unknown>; off: () => void } {
  let current = true;
  const heard = host.events.subscribe("app.backend", ({ app, state }) => {
    if (current && app === APP_ID && state === "started") hear();
  });
  return {
    heard,
    off() {
      current = false;
      heard.then((subscription) => subscription.close()).catch(() => undefined);
    },
  };
}
