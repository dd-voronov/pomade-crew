import type { ReactElement } from "react";

import type { CardNews } from "../../cards/api";
import { Button } from "../core/Button";
import { newsLook, waitsForContinue } from "./news";
import styles from "./NewsStrip.module.css";

/** The state of a card, under its head; with Continue where the Owner's answer waits for it. */
export function NewsStrip({ news, now, hint, onContinue }: { news: CardNews; now: number; /** What Continue does. */ hint: string; onContinue: (() => void) | undefined }): ReactElement {
  const { tone, lead, text } = newsLook(news, now);
  return (
    <div className={styles.strip} data-tone={tone} role="status">
      <p>
        <b>{lead}</b> {text}
      </p>
      {waitsForContinue(news) && (
        <Button size="small" hint={hint} onPress={onContinue}>
          Continue
        </Button>
      )}
    </div>
  );
}
