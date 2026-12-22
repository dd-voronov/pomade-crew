import type { ReactElement } from "react";

import { LEVEL_NAMES, type Level } from "../../tasks/models";
import styles from "./Difficulty.module.css";

const BARS: Record<Level, number> = { low: 1, medium: 2, high: 3, premium: 3 };

/** A task's difficulty as bars and its name. */
export function Difficulty({ level }: { level: Level | undefined }): ReactElement {
  if (level === undefined) return <>Not set</>;
  return (
    <span className={styles.level}>
      <span className={styles.bars} aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <b key={bar} data-full={bar <= BARS[level] || undefined} />
        ))}
      </span>
      {LEVEL_NAMES[level]}
    </span>
  );
}
