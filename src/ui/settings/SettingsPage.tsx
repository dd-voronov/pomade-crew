import type { HostClient } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import { CARD_WIDTHS, type CardWidth } from "../cards/CardView";
import { useCardWidth } from "../cards/cardWidth";
import styles from "./SettingsPage.module.css";

const NAMES: Record<CardWidth, string> = { 560: "Regular, 560 px", 800: "Wide, 800 px" };

/** Crew's settings, in its tab. */
export function SettingsPage({ host }: { host: HostClient }): ReactElement {
  const [width, saveWidth] = useCardWidth(host);
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>Crew settings</h1>
      </header>
      <div className={styles.body}>
        <fieldset className={styles.setting}>
          <legend>Card width</legend>
          <div className={styles.choices}>
            {CARD_WIDTHS.map((each) => (
              <label key={each} className={styles.choice}>
                <input type="radio" name="width" checked={width === each} onChange={() => saveWidth(each)} />
                {NAMES[each]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </main>
  );
}
