import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useState } from "react";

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
  /** Shown from the press on, until the file is read again. */
  const [asked, setAsked] = useState<Partial<CrewLimits>>({});
  const load = useCallback(async () => {
    const answer = (await host.apps.call<JsonValue>(APP_ID, LIMIT_METHODS.read)) as LimitsAnswer;
    setAsked({});
    return answer;
  }, [host]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, ALSO);
  const change = useCallback<LimitsKept["change"]>(
    (of, value) => {
      setFailed(undefined);
      setAsked((old) => ({ ...old, [of]: value }));
      host.apps.call<JsonValue>(APP_ID, LIMIT_METHODS.set, { [of]: value }).then(reload, (error: unknown) => {
        console.error(`Crew: the limit ${of} was not changed`, error);
        setAsked({});
        setFailed({ of, why: error instanceof Error ? error.message : String(error) });
      });
    },
    [host, reload],
  );
  return { limits: loaded.status === "ready" ? { ...loaded.value, ...asked } : undefined, failed, change };
}
