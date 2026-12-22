// "Waiting on you": the button in the top row and the list it shows and hides. The list goes up into the button and
// comes down from it.

import { type ReactElement, type ReactNode, useState } from "react";

import styles from "./Waiting.module.css";

const LIST = "waiting-on-you";

/** The button's look is all here and in `.button`: nothing else depends on it. */
export function WaitingButton({ count, shown, onPress }: { count: number; shown: boolean; onPress: () => void }): ReactElement {
  return (
    <button type="button" className={styles.button} aria-expanded={shown} aria-controls={shown ? LIST : undefined} title={shown ? "Hide the list" : "Show the list"} onClick={onPress}>
      Waiting on you
      {count > 0 && <span className={styles.count}>{count}</span>}
    </button>
  );
}

const isStill = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function WaitingPlace({ shown, children }: { shown: boolean; children: ReactNode }): ReactElement | null {
  const [was, setWas] = useState(shown);
  /** It was there when the screen came up: then it does not move in. */
  const [moves, setMoves] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (was !== shown) {
    setWas(shown);
    setMoves(true);
    setLeaving(!shown && !isStill());
  }
  if (!shown && !leaving) return null;
  return (
    <aside id={LIST} className={styles.place} data-moves={moves || undefined} data-leaving={leaving || undefined} inert={leaving} aria-label="Waiting on you" onAnimationEnd={() => setLeaving(false)}>
      {children}
    </aside>
  );
}
