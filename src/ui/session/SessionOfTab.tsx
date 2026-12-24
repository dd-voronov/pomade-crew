// The page for one who knows only the id of a Claude session: finds whose it is, and puts that session's own tab in the
// place of this one, so that a crewmate has one tab however it was opened.

import { HostError, type HostClient } from "pomade-kit/sdk";
import { type ReactElement, useEffect, useState } from "react";

import type { SessionKey } from "../../engine/sessionApi";
import { isSilent } from "../core/backend";
import { onBackendStart } from "../core/backendStarts";
import { inBackground } from "../core/log";
import { SESSION_OFF } from "../core/offWords";
import { StatePage } from "../core/StatePage";
import { foundTab } from "./openSession";
import { findSession } from "./sessionCalls";
import { SessionTab } from "./SessionTab";

const AGAIN_MS = 1000;
const SILENT_AFTER = 5;

type Now = "looking" | "starting" | "silent" | "missing" | "off" | { here: SessionKey };
const WORDS = {
  looking: "Looking for this session…",
  starting: "Crew is starting. The session opens in a moment.",
  silent: "Crew’s background part does not answer. Asking again…",
  missing: "Crew has no record of this session.",
  off: SESSION_OFF,
} as const;

export function SessionOfTab({ host, session }: { host: HostClient; session: string }): ReactElement {
  const [now, setNow] = useState<Now>("looking");
  useEffect(() => {
    let current = true;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      if (current) timer = setTimeout(() => void look(), AGAIN_MS);
    };
    const look = async (): Promise<void> => {
      clearTimeout(timer);
      try {
        const found = await findSession(host, session);
        if (!current) return;
        failures = 0;
        if (found.status !== "ok") {
          setNow(found.status);
          if (found.status === "starting") again();
          return;
        }
        try {
          await host.tabs.openApp(foundTab(found));
          inBackground(host.tabs.close(), "the tab was not closed");
        } catch (error) {
          console.error("Crew: the session's own tab was not opened", error);
          setNow({ here: found.key });
        }
      } catch (error) {
        if (!current) return;
        if (error instanceof HostError && error.code === "unknown-method") return setNow("off");
        if (!isSilent(error)) {
          console.error("Crew: a session was not looked up", error);
          return setNow("missing");
        }
        failures += 1;
        if (failures >= SILENT_AFTER) setNow("silent");
        again();
      }
    };
    // The session of a crew that worked in terminals is found once it works in its own.
    const starts = onBackendStart(host, () => void look());
    inBackground(starts.heard, "a start of the background part is not heard");
    void look();
    return () => {
      current = false;
      starts.off();
      clearTimeout(timer);
    };
  }, [host, session]);
  return typeof now === "object" ? <SessionTab host={host} sessionKey={now.here} /> : <StatePage title={WORDS[now]} />;
}
