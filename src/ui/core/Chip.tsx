import type { ReactElement, ReactNode } from "react";

import styles from "./Chip.module.css";

const KIND_NAMES = { decision: "Decision", note: "Note", merge: "Merge" };

/** What kind of card it is. */
export function KindChip({ kind, size = "regular" }: { kind: keyof typeof KIND_NAMES; size?: "regular" | "medium" | "large" }): ReactElement {
  return (
    <span className={styles.chip} data-kind={kind} data-size={size}>
      {KIND_NAMES[kind]}
    </span>
  );
}

/** What else stands in a card's place: a task, a terminal, a file. */
export function KindTag({ children }: { children: ReactNode }): ReactElement {
  return (
    <span className={styles.chip} data-kind="note" data-size="medium">
      {children}
    </span>
  );
}
