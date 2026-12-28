import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useRef, useState } from "react";

import { APP_ID } from "../../app";
import { type CrewLimits, LIMIT_METHODS, LIMITS_CHANGED, type LimitsAnswer } from "../../engine/limits";
import { useLoaded } from "../core/backend";

const never = (): boolean => false;
const ALSO = [LIMITS_CHANGED];

export type LimitsKept = {
  /** Undefined before the first answer. */
  limits: CrewLimits | undefined;
  /** The last change that did nothing, and why. */
  failed: { of: keyof CrewLimits; why: string } | undefined;
  change: <K extends keyof CrewLimits>(of: K, value: CrewLimits[K]) => void;
};

/** The Owner's limits, as the settings file says. */
export function useLimits(host: HostClient): LimitsKept {
  const [failed, setFailed] = useState<LimitsKept["failed"]>();
  /** Shown from the press on, until the file is read again with nothing left to save. */
  const [asked, setAsked] = useState<Partial<CrewLimits>>({});
  /** The newest value of each limit that is still to be saved. One is saved at a time, so an older one never lands last. */
  const waiting = useRef(new Map<keyof CrewLimits, CrewLimits[keyof CrewLimits]>());
  const saving = useRef(false);
  const changes = useRef(0);
  const load = useCallback(async () => {
    const before = saving.current ? undefined : changes.current;
    const answer = (await host.apps.call<JsonValue>(APP_ID, LIMIT_METHODS.read)) as LimitsAnswer;
    if (before === changes.current) setAsked({});
    return answer;
  }, [host]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, ALSO);
  const saveAll = useCallback(async () => {
    saving.current = true;
    for (let next = waiting.current.entries().next().value; next; next = waiting.current.entries().next().value) {
      const [of, value] = next;
      waiting.current.delete(of);
      try {
        await host.apps.call<JsonValue>(APP_ID, LIMIT_METHODS.set, { [of]: value });
      } catch (error) {
        console.error(`Crew: the limit ${of} was not changed`, error);
        // A newer value of it is on its way, and says itself whether it was saved.
        if (waiting.current.has(of)) continue;
        setAsked(({ [of]: _, ...rest }) => rest);
        setFailed({ of, why: error instanceof Error ? error.message : String(error) });
      }
    }
    saving.current = false;
    reload();
  }, [host, reload]);
  const change = useCallback<LimitsKept["change"]>(
    (of, value) => {
      setFailed(undefined);
      setAsked((old) => ({ ...old, [of]: value }));
      changes.current += 1;
      waiting.current.set(of, value);
      if (!saving.current) void saveAll();
    },
    [saveAll],
  );
  return { limits: loaded.status === "ready" ? { ...loaded.value, ...asked } : undefined, failed, change };
}
