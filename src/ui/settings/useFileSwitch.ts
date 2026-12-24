import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useMemo, useState } from "react";

import { APP_ID } from "../../app";
import type { FileSwitch, Turned } from "../../engine/fileSwitch";
import { useLoaded } from "../core/backend";

const never = (): boolean => false;

export type SwitchKept = {
  /** Undefined before the first answer. */
  on: boolean | undefined;
  /** Why the last press did nothing. */
  failed: string | undefined;
  turn: (on: boolean) => void;
};

/** A switch of the settings file, as the file says. */
export function useFileSwitch(host: HostClient, { read, set, changed }: FileSwitch): SwitchKept {
  const [failed, setFailed] = useState<string>();
  const load = useCallback(() => host.apps.call<JsonValue>(APP_ID, read) as Promise<Turned>, [host, read]);
  const also = useMemo(() => [changed], [changed]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, also);
  const turn = useCallback(
    (on: boolean) => {
      setFailed(undefined);
      host.apps.call<JsonValue>(APP_ID, set, { on }).then(reload, (error: unknown) => {
        console.error(`Crew: ${set} was refused`, error);
        setFailed(error instanceof Error ? error.message : String(error));
      });
    },
    [host, set, reload],
  );
  return { on: loaded.status === "ready" ? loaded.value.on : undefined, failed, turn };
}
