// The Group Leader's screen as Pomade's full-screen place holds it (`screen.open`, the manifest's `screens`): the whole
// area beside the Projects panel, one frame a group. The frame's key is the group's id, and Pomade keeps it for the run.

import type { HostClient } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import { StatePage } from "../core/StatePage";
import { MatePage } from "./MatePage";
import styles from "./MatePage.module.css";

export function MateScreen({ host }: { host: HostClient }): ReactElement {
  const { key: groupId } = host.welcome;
  if (groupId !== undefined) return <MatePage host={host} groupId={groupId} />;
  return (
    <main className={styles.instead}>
      <StatePage title="No group was named">A Group Leader’s screen is opened for one group.</StatePage>
    </main>
  );
}
