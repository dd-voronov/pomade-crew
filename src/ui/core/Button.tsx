import type { ReactElement, ReactNode } from "react";

import styles from "./Button.module.css";
import { PRESSED_IN_A_ROW } from "./presses";

export type ButtonProps = {
  children: ReactNode;
  /** What a press does; without it the button is off. */
  onPress?: (() => void) | undefined;
  /** The one button a user most likely wants is `primary`; a quiet way out is `ghost`; `lit` is one that has something to send; `stop` confirms what cannot be taken back. */
  look?: "plain" | "primary" | "danger" | "ghost" | "lit" | "stop" | undefined;
  size?: "regular" | "small";
  /** It holds an icon alone; `name` says what it is. */
  square?: boolean;
  /** It waits for something else first: drawn off, and a press shows what. */
  held?: boolean;
  /** What it does, or why it is off, for the pointer resting on it. */
  hint?: string | undefined;
  /** The number that presses it with Cmd; it is drawn on the button. Whoever draws the button hears the key. */
  shortcut?: number | undefined;
  /** Its name for a screen reader, where the words on it need the row they stand in; it has those words in it. */
  name?: string;
  /** It turns something on and off: whether that is on. */
  pressed?: boolean;
  /** It shows and hides something: whether that is shown, and its id. */
  expands?: { id: string; open: boolean };
};

export function Button({ children, onPress, look = "plain", size = "regular", square, held = false, hint, shortcut, name, pressed, expands }: ButtonProps): ReactElement {
  return (
    <button type="button" className={styles.button} data-look={look} data-size={size} data-square={square || undefined} disabled={onPress === undefined} aria-disabled={held || undefined} aria-label={name} aria-pressed={pressed} aria-expanded={expands?.open} aria-controls={expands?.open ? expands.id : undefined} title={hint} aria-keyshortcuts={shortcut === undefined ? undefined : `Meta+${shortcut}`} onClick={onPress}>
      {children}
      {shortcut !== undefined && (
        <kbd className={styles.key} aria-hidden="true">
          ⌘{shortcut}
        </kbd>
      )}
    </button>
  );
}

/** A square button that shows only an icon; `label` is its name and its tooltip. `inARow`: it is meant to be pressed many times in a row. */
export function IconButton({ label, onPress, inARow = false, children }: { label: string; onPress: () => void; inARow?: boolean; children: ReactNode }): ReactElement {
  return (
    <button type="button" className={styles.icon} {...(inARow ? PRESSED_IN_A_ROW : {})} aria-label={label} title={label} onClick={onPress}>
      {children}
    </button>
  );
}
