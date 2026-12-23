import { type ReactElement, type ReactNode, useId, useState } from "react";

import styles from "./Tip.module.css";

/** Pomade's tooltip: words under a control, inside the window. A screen reader has them whether they are shown or not. */
export function Tip({ words, children }: { words: string; children: (describedBy: string) => ReactNode }): ReactElement {
  const id = useId();
  const [at, setAt] = useState<{ top: number; right: number }>();
  const show = (element: HTMLElement) => {
    const { bottom, right } = element.getBoundingClientRect();
    setAt({ top: bottom + 6, right: window.innerWidth - right });
  };
  const hide = () => setAt(undefined);
  return (
    <span className={styles.over} onPointerEnter={(event) => show(event.currentTarget)} onPointerLeave={hide} onFocus={(event) => show(event.currentTarget)} onBlur={hide} onWheel={hide}>
      {children(id)}
      <span id={id} className={styles.tip} role="tooltip" hidden={!at} style={at}>
        {words}
      </span>
    </span>
  );
}
