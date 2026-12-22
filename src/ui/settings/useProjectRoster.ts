import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { AGENTS_APP, isProjectRoster, type ProjectRoster, ROSTER_EVENTS, ROSTER_OPTIONS } from "../../tasks/projectRoster";
import { isSilent } from "../core/backend";
import { inBackground } from "../core/log";

/** The limits move with the clock too, and no event tells of that. */
const ASK_AGAIN_MS = 60_000;

/** Every agent of the workspace as the Agents app answers now: undefined before its first answer, "off" when it gives none Crew can use. */
export function useProjectRoster(host: HostClient): ProjectRoster | "off" | undefined {
  const [roster, setRoster] = useState<ProjectRoster | "off">();
  useEffect(() => {
    let current = true;
    let asked = 0;
    let shown = 0;
    const ask = () => {
      const turn = ++asked;
      const show = (answer: ProjectRoster | "off") => {
        // An answer that took longer than a later one is out of date.
        if (!current || turn < shown) return;
        shown = turn;
        setRoster(answer);
      };
      host.apps.call(AGENTS_APP, ROSTER_OPTIONS).then(
        (answer: unknown) => show(isProjectRoster(answer) ? answer : "off"),
        (error: unknown) => {
          if (!isSilent(error)) console.error("Crew: the agents could not be read", error);
          show("off");
        },
      );
    };
    const askInSight = () => {
      if (document.visibilityState === "visible") ask();
    };
    const subscriptions = ROSTER_EVENTS.map((event) =>
      host.events.subscribe(event, () => {
        if (current) ask();
      }),
    );
    // The first ask waits until changes are heard, so none falls between the two.
    inBackground(
      Promise.all(subscriptions).finally(() => {
        if (current) ask();
      }),
      "changes of the agents are not heard",
    );
    const timer = setInterval(askInSight, ASK_AGAIN_MS);
    document.addEventListener("visibilitychange", askInSight);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", askInSight);
      for (const subscription of subscriptions) subscription.then((heard) => heard.close()).catch(() => undefined);
    };
  }, [host]);
  return roster;
}
