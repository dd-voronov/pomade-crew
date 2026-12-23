import type { BrowserFact } from "pomade-kit/protocol";
import { HostError, type HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { browserKey } from "../../engine/browserKeys";
import type { TaskPage } from "./taskPage";

/** The page a task has open in Pomade, as it is now: `null` for none, undefined while that is not known, and in a Pomade without pages. */
export function usePage(host: HostClient, page: TaskPage | undefined): BrowserFact | null | undefined {
  const key = page && browserKey(page.groupId, page.task);
  const [read, setRead] = useState<{ key: string; fact: BrowserFact | null }>();
  useEffect(() => {
    if (key === undefined) return;
    let current = true;
    let heard = false;
    const hearing = host.events.subscribe("browsers.changed", (changed) => {
      if (!current || changed.key !== key) return;
      heard = true;
      setRead({ key, fact: changed.browser });
    });
    // Read once changes are heard, so none falls between the two.
    hearing
      .then(() => host.browsers.get(key))
      .then(
        (fact) => {
          if (current && !heard) setRead({ key, fact });
        },
        (error: unknown) => {
          if (!(error instanceof HostError && error.code === "unknown-method")) console.error("Crew: a crewmate's page was not read", error);
        },
      );
    return () => {
      current = false;
      hearing.then((heard) => heard.close()).catch(() => undefined);
    };
  }, [host, key]);
  return key !== undefined && read?.key === key ? read.fact : undefined;
}
