import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useState } from "react";

import { APP_ID } from "../../app";
import { GENERAL_METHODS, type GeneralInstructions, INSTRUCTIONS_CHANGED } from "../../engine/generalInstructions";
import { useLoaded } from "../core/backend";

const ALSO: readonly string[] = [INSTRUCTIONS_CHANGED];
const never = (): boolean => false;

export type General = {
  /** Undefined before the first answer. */
  on: boolean | undefined;
  /** Why the last press did nothing. */
  failed: string | undefined;
  turn: (on: boolean) => void;
};

/** Whether the crew reads the workspace's instructions, as the settings file says. */
export function useGeneralInstructions(host: HostClient): General {
  const [failed, setFailed] = useState<string>();
  const load = useCallback(() => host.apps.call<JsonValue>(APP_ID, GENERAL_METHODS.read) as Promise<GeneralInstructions>, [host]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, ALSO);
  const turn = useCallback(
    (on: boolean) => {
      setFailed(undefined);
      host.apps.call<JsonValue>(APP_ID, GENERAL_METHODS.set, { on }).then(reload, (error: unknown) => {
        console.error("Crew: the general instructions were not turned", error);
        setFailed(error instanceof Error ? error.message : String(error));
      });
    },
    [host, reload],
  );
  return { on: loaded.status === "ready" ? loaded.value.on : undefined, failed, turn };
}
