import type { ConnectResult } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import styles from "./App.module.css";
import { StatePage } from "./core/StatePage";
import { Panel } from "./panel/Panel";
import { Tab } from "./tab/Tab";

/** What Pomade opened the frame for: the side panel or a tab. A plain browser has no host to show cards of. */
export function App({ connection }: { connection: ConnectResult }): ReactElement {
  if (connection.status !== "connected") {
    return (
      <main className={styles.alone}>
        <StatePage title="Crew runs inside Pomade." />
      </main>
    );
  }
  const { host } = connection;
  return host.welcome.surface === "panel" ? <Panel host={host} /> : <Tab host={host} />;
}
