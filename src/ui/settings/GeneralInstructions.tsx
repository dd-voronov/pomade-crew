import { type ReactElement, useId } from "react";

import crew from "./Crewmates.module.css";
import styles from "./Runbooks.module.css";
import page from "./SettingsPage.module.css";
import type { General } from "./useGeneralInstructions";

const NAME = "Your general instructions";

/** Whether the crew reads the workspace's instructions; one switch for first mates and crewmates. */
export function GeneralInstructions({ on, failed, onTurn }: { on: boolean; failed: string | undefined; onTurn: General["turn"] }): ReactElement {
  const [heading, about] = [useId(), useId()];
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2 id={heading}>What the crew reads</h2>
      <p className={crew.hint}>For the first mates and crewmates of all groups.</p>
      <div className={crew.block}>
        <div className={styles.book}>
          <div id={about} className={styles.paragraphs}>
            <b>{NAME}</b>
            <p className={styles.about}>The workspace’s CLAUDE.md with all it imports, and any CLAUDE.md in a folder above the project.</p>
            <p className={styles.about}>Off leaves them out. What stays: Agents/Crew-agent/CLAUDE.md with its imports, GROUP.md, your directions, runbooks, and for a crewmate its project’s CLAUDE.md.</p>
            <p className={styles.about}>Crewmates that start after a change follow it. A first mate is told at its next turn, but the old text leaves its conversation only when that is summed up, or with Start fresh.</p>
            {failed !== undefined && (
              <p role="alert" className={`${styles.about} ${styles.bad}`}>
                It was not turned {on ? "off" : "on"}: {failed}
              </p>
            )}
          </div>
          <button type="button" role="switch" className={styles.switch} aria-label={NAME} aria-describedby={about} aria-checked={on} onClick={() => onTurn(!on)} />
        </div>
      </div>
    </section>
  );
}
