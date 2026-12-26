// A crewmate's session in a tab of its project. The tab shows the state of its agent, as a terminal's does, and the name of
// its task. A copy of the tab has no key, and Pomade takes only a title for it.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, useRef } from "react";

import { cardRoute } from "../../cards/cardRoute";
import { withoutCodeMarks } from "../../cards/codeMarks";
import type { SessionAnswer, SessionKey, SessionStanding } from "../../engine/sessionApi";
import { inBackground } from "../core/log";
import { sessionPopupKey } from "./openSession";
import { SessionView } from "./SessionView";

const STATES: Record<SessionStanding, "working" | "needs-you" | "idle" | null> = { working: "working", waiting: "needs-you", paused: "needs-you", idle: "idle", closed: null };

export function SessionTab({ host, sessionKey }: { host: HostClient; sessionKey: SessionKey }): ReactElement {
  const { project } = host.welcome;
  const told = useRef("");
  const tell = (answer: SessionAnswer) => {
    if (answer.status !== "ok") return;
    const shows = { title: withoutCodeMarks(answer.title), state: STATES[answer.standing] };
    const words = JSON.stringify(shows);
    if (words === told.current) return;
    told.current = words;
    const isCopy = host.welcome.key === undefined;
    if (isCopy && !shows.title) return;
    const said = isCopy ? host.tabs.setTitle(shows.title) : host.tabs.update({ key: sessionPopupKey(sessionKey), projectId: project.id, quiet: true, ...shows });
    inBackground(said, "the tab does not show its state");
  };
  return <SessionView host={host} sessionKey={sessionKey} onAnswer={tell} onShowCard={(cardId) => inBackground(host.tabs.openApp({ route: cardRoute(cardId), projectId: project.id }), "the card was not opened")} />;
}
