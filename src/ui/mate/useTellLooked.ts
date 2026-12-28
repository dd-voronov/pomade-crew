// Tells the backend that the Owner has a group's screen in front: what finished in the group until then is no news. Pomade
// does not say when it puts the screen behind a project, so it counts as looked at when it opens, and each time the keyboard
// comes to it or leaves it.

import type { HostClient } from "pomade-kit/sdk";
import { useEffect } from "react";

import { inBackground } from "../core/log";
import { tellLooked } from "./crewCalls";

/** `isOwn`: the crew works in sessions of Crew's own; no other backend keeps this. */
export function useTellLooked(host: HostClient, groupId: string, isOwn: boolean): void {
  useEffect(() => {
    if (!isOwn) return;
    const tell = () => inBackground(tellLooked(host, groupId), "the look at the group was not noted");
    tell();
    window.addEventListener("focus", tell);
    window.addEventListener("blur", tell);
    return () => {
      window.removeEventListener("focus", tell);
      window.removeEventListener("blur", tell);
    };
  }, [host, groupId, isOwn]);
}
