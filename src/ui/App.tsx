import type { ConnectResult } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import styles from "./App.module.css";
import { useMacHours } from "./core/macClock";
import { StatePage } from "./core/StatePage";
import { FirstMateScreen } from "./firstMate/FirstMateScreen";
import { MateScreen } from "./mate/MateScreen";
import { Panel } from "./panel/Panel";
import { Tab } from "./tab/Tab";

/** The First Mate’s, one for the workspace; `first-mate` is the screen of a Group Leader, one for each group. */
const WORKSPACE_SCREEN = "workspace";

/** What Pomade opened the frame for: the side panel, a tab or the whole area beside the Projects panel. A plain browser has no host to show cards of. */
export function App({ connection }: { connection: ConnectResult }): ReactElement {
  useMacHours();
  if (connection.status !== "connected") {
    return (
      <main className={styles.alone}>
        <StatePage title="Crew runs inside Pomade." />
      </main>
    );
  }
  const { host } = connection;
  const { surface, screen } = host.welcome;
  if (surface === "panel") return <Panel host={host} />;
  if (surface !== "screen") return <Tab host={host} />;
  return screen === WORKSPACE_SCREEN ? <FirstMateScreen host={host} /> : <MateScreen host={host} />;
}
