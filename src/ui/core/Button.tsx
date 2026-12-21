import type { ReactElement, ReactNode } from "react";

import styles from "./Button.module.css";

export type ButtonProps = {
  children: ReactNode;
  /** What a press does; without it the button is off. */
  onPress?: (() => void) | undefined;
  /** The one button a user most likely wants is `primary`; a quiet way out is `ghost`. */
  look?: "plain" | "primary" | "danger" | "ghost" | undefined;
  size?: "regular" | "small";
  /** It waits for something else first: drawn off, and a press shows what. */
  held?: boolean;
  /** What it does, or why it is off, for the pointer resting on it. */
  hint?: string | undefined;
};

export function Button({ children, onPress, look = "plain", size = "regular", held = false, hint }: ButtonProps): ReactElement {
  return (
    <button type="button" className={styles.button} data-look={look} data-size={size} disabled={onPress === undefined} aria-disabled={held || undefined} title={hint} onClick={onPress}>
      {children}
    </button>
  );
}

/** A square button that shows only an icon; `label` is its name and its tooltip. */
export function IconButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }): ReactElement {
  return (
    <button type="button" className={styles.icon} aria-label={label} title={label} onClick={onPress}>
      {children}
    </button>
  );
}
