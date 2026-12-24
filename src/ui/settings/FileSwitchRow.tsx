import { type ReactElement, type ReactNode, useId } from "react";

import crew from "./Crewmates.module.css";
import styles from "./Runbooks.module.css";
import page from "./SettingsPage.module.css";
import type { SwitchKept } from "./useFileSwitch";

export type FileSwitchRowProps = { heading: string; hint?: string; name: string; kept: SwitchKept & { on: boolean }; /** Paragraphs of the class it is given. */ children: (about: string | undefined) => ReactNode };

/** One switch of the settings file as a setting of its own: what it is, what off means, and why a press did nothing. */
export function FileSwitchRow({ heading: title, hint, name, kept: { on, failed, turn }, children }: FileSwitchRowProps): ReactElement {
  const [heading, about] = [useId(), useId()];
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2 id={heading}>{title}</h2>
      {hint !== undefined && <p className={crew.hint}>{hint}</p>}
      <div className={crew.block}>
        <div className={styles.book}>
          <div id={about} className={styles.paragraphs}>
            <b>{name}</b>
            {children(styles.about)}
            {failed !== undefined && (
              <p role="alert" className={`${styles.about} ${styles.bad}`}>
                It was not turned {on ? "off" : "on"}: {failed}
              </p>
            )}
          </div>
          <button type="button" role="switch" className={styles.switch} aria-label={name} aria-describedby={about} aria-checked={on} onClick={() => turn(!on)} />
        </div>
      </div>
    </section>
  );
}
