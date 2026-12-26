// Crew's tab: one card, a session, the settings, or nothing chosen yet, by its route.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, useEffect } from "react";

import { StatePage } from "../core/StatePage";
import { inBackground } from "../core/log";
import { useAnnounceCard } from "../core/openTabs";
import { parseRoute, type Route, SETTINGS_TAB } from "../core/routes";
import { useRoute } from "../core/useRoute";
import { SessionOfTab } from "../session/SessionOfTab";
import { SessionTab } from "../session/SessionTab";
import { SkillNotice } from "../SkillNotice";
import { SettingsPage } from "../settings/SettingsPage";
import { CardPage } from "./CardPage";
import styles from "./Tab.module.css";

export function Tab({ host }: { host: HostClient }): ReactElement {
  const route = useRoute(host);
  const { project } = host.welcome;
  const at = parseRoute(route);
  useAnnounceCard(project.id, at.page === "card" ? at.cardId : undefined);
  useOwnTitle(host, at.page);
  if (at.page === "settings") return <SettingsPage host={host} />;
  if (at.page === "session") return <SessionTab key={route} host={host} sessionKey={at.key} />;
  if (at.page === "session-of") {
    return (
      <main className={styles.stage}>
        <SessionOfTab key={route} host={host} session={at.session} />
      </main>
    );
  }
  if (at.page === "card") {
    return (
      <main className={styles.stage}>
        <CardPage key={at.cardId} host={host} project={project} cardId={at.cardId} />
      </main>
    );
  }
  return (
    <>
      <SkillNotice host={host} />
      <main className={styles.stage}>
        <StatePage title="Pick a card in the side panel" />
      </main>
    </>
  );
}

/** A copy of a session's or the settings' tab has their title and no key; Pomade can show a card in it later. */
function useOwnTitle(host: HostClient, page: Route["page"]): void {
  const title = page === "settings" ? SETTINGS_TAB.title : page === "card" || page === "blank" ? "Crew" : undefined;
  useEffect(() => {
    if (title !== undefined && host.welcome.key === undefined) inBackground(host.tabs.setTitle(title), "the tab was not titled");
  }, [host, title]);
}
