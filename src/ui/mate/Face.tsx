// A crewmate's sign: its project's letters in a ring of its state's colour, with the state's mark.

import type { ReactElement } from "react";

import { type CrewState, STATES } from "./crewState";
import styles from "./Face.module.css";
import { lettersOf } from "./words";

export function Face({ state, project }: { state: CrewState; project: string }): ReactElement {
  const { colour, mark, dashed } = STATES[state];
  return (
    <span className={styles.face} data-colour={colour} data-dashed={dashed} data-busy={state === "working" || state === "pausing" || undefined} data-held={state === "paused" || undefined} aria-hidden="true">
      <span className={styles.letters}>{lettersOf(project)}</span>
      {mark !== undefined && <i className={styles.mark}>{mark}</i>}
    </span>
  );
}

export function StateWords({ state }: { state: CrewState }): ReactElement {
  const { label, colour } = STATES[state];
  return (
    <span className={styles.state} data-colour={colour}>
      {label}
    </span>
  );
}
