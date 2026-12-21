// Crew's frames tell each other what its tabs show, so the panel can light the row of the open card. Pomade
// tells a frame only of itself. The frames share one origin, and a channel keeps nothing: a closed tab
// cannot leave a row lit.

import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { inBackground } from "./log";
import { parseRoute } from "./routes";

type Said =
  /** Which routes are open in this project? */
  | { type: "who"; projectId: string }
  /** The project's tab is at this route now; `null` once it is closed. `asked`: it answers a `who`. */
  | { type: "at"; projectId: string; route: string | null; asked: boolean };

const CHANNEL = "pomade-crew:tabs";

function listen(hear: (said: Said) => void): { say: (said: Said) => void; stop: () => void } {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Said>) => hear(data);
  return { say: (said) => channel.postMessage(said), stop: () => channel.close() };
}

/** The tab's side: it says where it is, on each move and when asked, and that it is gone. */
export function useAnnounceTab(projectId: string, route: string): void {
  useEffect(() => {
    if (route === "") return;
    const { say, stop } = listen((said) => {
      if (said.type === "who" && said.projectId === projectId) say({ type: "at", projectId, route, asked: true });
    });
    const gone = () => say({ type: "at", projectId, route: null, asked: false });
    say({ type: "at", projectId, route, asked: false });
    window.addEventListener("pagehide", gone);
    return () => {
      window.removeEventListener("pagehide", gone);
      stop();
    };
  }, [projectId, route]);
}

/** The panel's side: the card open in the project's tab, if any. */
export function useOpenCard(projectId: string): string | undefined {
  const [open, setOpen] = useState<{ projectId: string; route: string | null }>();
  useEffect(() => {
    const { say, stop } = listen((said) => {
      if (said.type === "at" && said.projectId === projectId) setOpen(said);
    });
    say({ type: "who", projectId });
    return stop;
  }, [projectId]);
  if (open?.projectId !== projectId || open.route === null) return undefined;
  const route = parseRoute(open.route);
  return route.page === "card" ? route.cardId : undefined;
}

/**
 * The strip icon's own tab gives way to the project's tab with a card: Pomade opens the first for every click
 * on the icon and shows cards in the second, and two Crew tabs side by side would be one too many. Opened
 * while a card's tab is there, it brings that one forward and closes; when a card's tab opens, it closes.
 */
export function useGiveWay(host: HostClient, projectId: string, route: string): void {
  useEffect(() => {
    if (route !== "" || host.welcome.surface !== "tab") return;
    let left = false;
    const { say, stop } = listen((said) => {
      if (left || said.type !== "at" || said.projectId !== projectId || said.route === null) return;
      left = true;
      const { route: open, asked } = said;
      const forward = asked ? host.tabs.openApp({ route: open, projectId }) : Promise.resolve();
      inBackground(forward.then(() => host.tabs.close()), "the empty tab did not close");
    });
    say({ type: "who", projectId });
    return stop;
  }, [host, projectId, route]);
}
