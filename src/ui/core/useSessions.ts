import { HostError, type HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { APP_ID } from "../../app";
import { ENGINE_METHODS } from "../../engine/api";
import { isSilent } from "./backend";

const ASK_AGAIN_MS = 1000;

/**
 * Whose sessions the crew works in, as the backend that runs says: only one with sessions of Crew's own answers for
 * its engines. Undefined before the first answer; `terminals` as well while no backend is there, until one answers.
 */
export function useSessions(host: HostClient): "terminals" | "own" | undefined {
  const [sessions, setSessions] = useState<"terminals" | "own">();
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      host.apps.call(APP_ID, ENGINE_METHODS.state).then(
        () => {
          if (current) setSessions("own");
        },
        (error: unknown) => {
          if (!current) return;
          setSessions("terminals");
          if (error instanceof HostError && error.code === "unknown-method") return;
          if (!isSilent(error)) console.error("Crew: the backend did not say how the crew works", error);
          timer = setTimeout(ask, ASK_AGAIN_MS);
        },
      );
    };
    ask();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [host]);
  return sessions;
}
