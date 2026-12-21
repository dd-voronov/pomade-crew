import type { ReactElement } from "react";

import styles from "./Segments.module.css";

/** Two or more views that take turns in one place: a press shows the one it names. */
export function Segments<Id extends string>({ label, segments, shown, onShow }: { label: string; segments: readonly { id: Id; label: string }[]; shown: Id; onShow: (id: Id) => void }): ReactElement {
  return (
    <div className={styles.segments} role="group" aria-label={label}>
      {segments.map((each) => (
        <button key={each.id} type="button" aria-pressed={each.id === shown} onClick={() => onShow(each.id)}>
          {each.label}
        </button>
      ))}
    </div>
  );
}
