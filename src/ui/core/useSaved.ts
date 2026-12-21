import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useEffect, useState } from "react";

import { inBackground } from "./log";

/**
 * A value of Crew's state in Pomade, shared by its frames, and how to change it: undefined until it is read,
 * `null` when it is not set.
 */
export function useSaved<T extends JsonValue>(host: HostClient, key: string): [value: T | null | undefined, save: (value: T) => void] {
  const [saved, setSaved] = useState<{ key: string; value: T | null }>();
  useEffect(() => {
    let current = true;
    // A change heard before the first read answers is newer than that answer.
    let heard = false;
    const stop = host.state.onChange((changed, value) => {
      if (changed !== key) return;
      heard = true;
      setSaved({ key, value: value as T | null });
    });
    const first = (value: T | null) => {
      if (current && !heard) setSaved({ key, value });
    };
    host.state.get<T>(key).then(first, () => first(null));
    return () => {
      current = false;
      stop();
    };
  }, [host, key]);
  // Pomade tells the other frames of a change, not the one that made it.
  const save = useCallback(
    (value: T) => {
      setSaved({ key, value });
      inBackground(host.state.set(key, value), `${key} was not saved`);
    },
    [host, key],
  );
  return [saved?.key === key ? saved.value : undefined, save];
}
