// Small signs of how far something is: a step for each part of a plan or a program, a bar for an amount; and the tag of a
// specialist's role.

import type { ReactElement } from "react";

import styles from "./Measures.module.css";
import { roleWords } from "./words";

/** With more parts than this they are one bar. */
const PIPS = 8;

/** `wide`: they share the width there is. */
export function Pips({ done, of, wide }: { done: number; of: number; wide?: true }): ReactElement | null {
  if (of === 0) return null;
  if (of > PIPS) return <Bar share={done / of} plain />;
  return (
    <span className={styles.pips} data-wide={wide} aria-hidden="true">
      {Array.from({ length: of }, (_, at) => (
        <i key={at} data-done={at < done || undefined} />
      ))}
    </span>
  );
}

/** `plain`: it measures work, so a full one is no warning. */
export function Bar({ share, plain }: { share: number; plain?: true }): ReactElement {
  const level = plain ? "plain" : share >= 1 ? "over" : share >= 0.85 ? "near" : undefined;
  return (
    <span className={styles.bar} data-level={level} aria-hidden="true">
      <i style={{ width: `${Math.min(100, share * 100)}%` }} />
    </span>
  );
}

export const RoleTag = ({ specialist }: { specialist: string }): ReactElement => <span className={styles.role}>{roleWords(specialist)}</span>;
