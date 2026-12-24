import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useEffect } from "react";

import { APP_ID } from "../../app";
import { RUNBOOK_METHODS, type RunbookLists, RUNBOOKS_CHANGED } from "../../engine/runbooks";
import { useLoaded } from "../core/backend";

const ALSO: readonly string[] = [RUNBOOKS_CHANGED];
const ASK_AGAIN_MS = 1000;
const never = (): boolean => false;

/** The runbooks now: null while no group's engine runs, undefined before the first answer. */
export function useRunbooks(host: HostClient): { lists: RunbookLists | null | undefined; ask: (method: keyof typeof RUNBOOK_METHODS, params?: JsonValue) => Promise<JsonValue> } {
  const ask = useCallback((method: keyof typeof RUNBOOK_METHODS, params: JsonValue = null) => host.apps.call<JsonValue>(APP_ID, RUNBOOK_METHODS[method], params), [host]);
  const load = useCallback(() => ask("list") as unknown as Promise<RunbookLists | null>, [ask]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, ALSO);
  const isAway = loaded.status === "ready" && loaded.value === null;
  useEffect(() => {
    if (!isAway) return;
    const timer = setInterval(reload, ASK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [isAway, reload]);
  return { lists: loaded.status === "ready" ? loaded.value : undefined, ask };
}
