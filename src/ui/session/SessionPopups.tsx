// The sessions among Pomade's popups: Pomade draws the frame and the head of each, and says where its inside is.

import type { PopupsState } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import { sessionOf } from "./openSession";
import styles from "./SessionPopups.module.css";
import { SessionView } from "./SessionView";

export function SessionPopups({ host, views, onShowCard }: { host: HostClient; views: PopupsState["views"]; /** `key`: that of the view the card was named in. */ onShowCard: (cardId: string, key: string) => void }): ReactElement {
  return (
    <>
      {views.map(({ key, rect }) => {
        const session = sessionOf(key);
        return (
          session && (
            <div key={key} className={styles.inside} data-popup="" style={rect}>
              <SessionView host={host} sessionKey={session} onShowCard={(cardId) => onShowCard(cardId, key)} />
            </div>
          )
        );
      })}
    </>
  );
}
