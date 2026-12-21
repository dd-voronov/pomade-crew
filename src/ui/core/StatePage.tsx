import type { ReactElement, ReactNode } from "react";

import { Button } from "./Button";
import { InboxIcon, WarningIcon } from "./icons";
import styles from "./StatePage.module.css";

/** The tab when it has no card to draw: an icon, a title, what is behind it, and at most one button. */
export function StatePage({ tone = "neutral", title, path, children, action }: {
  tone?: "neutral" | "warning";
  title: string;
  /** A file the state is about. */
  path?: string | undefined;
  children?: ReactNode;
  action?: { label: string; run: () => void } | undefined;
}): ReactElement {
  return (
    <section className={styles.state} data-tone={tone}>
      <span className={styles.icon}>{tone === "warning" ? <WarningIcon size={24} /> : <InboxIcon size={24} />}</span>
      <h1 className={styles.title}>{title}</h1>
      {path !== undefined && <div className={styles.path}>{path}</div>}
      {children !== undefined && <p className={styles.text}>{children}</p>}
      {action && (
        <span className={styles.action}>
          <Button onPress={action.run}>{action.label}</Button>
        </span>
      )}
    </section>
  );
}
