// Under a project that is open for work, in a group with a read-only one: whether its checks start a browser or an app,
// which can't run under the guard on the read-only projects. One note under the list says what the tick takes away.

import { type ReactElement, useState } from "react";

import styles from "./BrowserTick.module.css";
import type { BrowserChecks } from "./workCalls";
import { guardWords, tickWords } from "./workWords";

/** The class of a project's row that has room for the tick under its name. */
export const WITH_TICK = styles.row;

export function BrowserTick({ project, checks, off }: { project: { id: string; name: string }; checks: BrowserChecks; off: boolean }): ReactElement {
  /** What was pressed, until it holds or is refused. */
  const [pressed, setPressed] = useState<boolean>();
  const [refusal, setRefusal] = useState<string>();
  const isOn = checks.isOn(project.id);
  const ticked = pressed ?? isOn ?? false;
  const press = (next: boolean) => {
    if (pressed !== undefined) return;
    setPressed(next);
    setRefusal(undefined);
    void checks.choose(project, next).then((said) => {
      setPressed(undefined);
      setRefusal(said);
    });
  };
  const words = tickWords(ticked, checks.readOnly);
  return (
    <>
      <label className={styles.tick}>
        <input type="checkbox" aria-label={`${project.name}: ${words}`} disabled={off || isOn === undefined} checked={ticked} onChange={({ target }) => press(target.checked)} />
        <span>{words}</span>
      </label>
      {refusal !== undefined && (
        <p className={styles.refusal} role="alert">
          {refusal}
        </p>
      )}
    </>
  );
}

export const GuardNote = ({ readOnly }: { readOnly: readonly string[] }): ReactElement => <p className={styles.note}>{guardWords(readOnly)}</p>;
