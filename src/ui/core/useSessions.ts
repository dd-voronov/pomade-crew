import { HostError, type HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { APP_ID } from "../../app";
import { ENGINE_METHODS, type Sessions } from "../../engine/api";
import { isSilent } from "./backend";
import { onBackendStart } from "./backendStarts";
import { inBackground } from "./log";

const ASK_AGAIN_MS = 1000;

/**
 * Whose sessions the crew works in, as the backend that runs says, asked again at each start of it: only one with
 * sessions of Crew's own answers for its engines. Undefined before the first answer; `terminals` as well while no
 * backend was there yet. One that is starting again leaves the last answer.
 */
export function useSessions(host: HostClient): Sessions | undefined {
  const [sessions, setSessions] = useState<Sessions>();
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      clearTimeout(timer);
      host.apps.call(APP_ID, ENGINE_METHODS.state).then(
        () => {
          if (current) setSessions("own");
        },
        (error: unknown) => {
          if (!current) return;
          if (error instanceof HostError && error.code === "unknown-method") return setSessions("terminals");
          setSessions((last) => last ?? "terminals");
          if (!isSilent(error)) console.error("Crew: the backend did not say how the crew works", error);
          timer = setTimeout(ask, ASK_AGAIN_MS);
        },
      );
    };
    const starts = onBackendStart(host, ask);
    inBackground(starts.heard, "a start of the background part is not heard");
    ask();
    return () => {
      current = false;
      starts.off();
      clearTimeout(timer);
    };
  }, [host]);
  return sessions;
}
