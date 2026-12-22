// Crew's tab: one card, the settings, a first mate's screen, or nothing chosen yet, by its route.

import type { HostClient } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import { StatePage } from "../core/StatePage";
import { useAnnounceTab, useGiveWay } from "../core/openTabs";
import { parseRoute } from "../core/routes";
import { useRoute } from "../core/useRoute";
import { MatePage } from "../mate/MatePage";
import { SkillNotice } from "../SkillNotice";
import { SettingsPage } from "../settings/SettingsPage";
import { CardPage } from "./CardPage";
import styles from "./Tab.module.css";

export function Tab({ host }: { host: HostClient }): ReactElement {
  const route = useRoute(host);
  const { project } = host.welcome;
  useAnnounceTab(project.id, route);
  useGiveWay(host, project.id, route);
  const at = parseRoute(route);
  if (at.page === "settings") return <SettingsPage host={host} />;
  if (at.page === "mate") return <MatePage key={at.groupId} host={host} groupId={at.groupId} />;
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
