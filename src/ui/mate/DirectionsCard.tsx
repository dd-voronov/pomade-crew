// A group's standing directions in the main popup, those for every group with them: the new ones to keep or dismiss, and
// under them the approved ones. With it the button that opens it.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useState } from "react";

import type { Direction, DirectionsAnswer } from "../../directions/api";
import { Button } from "../core/Button";
import type { Loaded } from "../core/backend";
import { type Review, review } from "./directionCalls";
import { approvedParts, originWords } from "./directions";
import styles from "./DirectionsCard.module.css";
import { PopupFrame } from "./PopupFrame";

/** Beside "Waiting on you", which never counts these lines. */
export function DirectionsButton({ loaded, onPress }: { loaded: Loaded<DirectionsAnswer>; onPress: () => void }): ReactElement {
  const count = loaded.status === "ready" && loaded.value.status === "ok" ? loaded.value.newCount : 0;
  return (
    <Button size="small" hint={count > 0 ? `${count} new` : undefined} onPress={onPress}>
      Directions
      {count > 0 && <span className={styles.count}>{count}</span>}
    </Button>
  );
}

export type DirectionsCardProps = {
  host: HostClient;
  groupId: string;
  group: string;
  loaded: Loaded<DirectionsAnswer>;
  tools: ReactNode;
  width: number | undefined;
  /** Says a sentence over the screen. */
  tell: (words: string) => void;
  onChanged: () => void;
};

export function DirectionsCard({ host, groupId, group, loaded, tools, width, tell, onChanged }: DirectionsCardProps): ReactElement {
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const press = (how: Review, { id }: Direction) => {
    if (busy) return;
    setBusy(true);
    setRefusal(undefined);
    void review(host, how, { groupId, id }).then((said) => {
      setBusy(false);
      setRefusal(said);
      if (said === undefined && how !== "keep") tell("Removed. The first mate will not suggest it again.");
      onChanged();
    });
  };
  const lines = loaded.status === "ready" && loaded.value.status === "ok" ? loaded.value.lines : undefined;
  const fresh = lines?.filter(({ isNew }) => isNew) ?? [];
  return (
    <PopupFrame tag="Directions" name={`${group} and every group`} tools={tools} width={width} foot="To add or change one, tell the first mate.">
      {refusal !== undefined && (
        <p className={styles.refusal} role="alert">
          {refusal}
        </p>
      )}
      <div className={styles.body}>
        {loaded.status === "silent" && <p className={styles.faint}>Crew’s background part does not answer. Asking again…</p>}
        {lines?.length === 0 && <p className={styles.faint}>No directions yet.</p>}
        {fresh.length > 0 && (
          <section aria-label="New, already in use">
            <h2>New, already in use</h2>
            <ul>
              {fresh.map((line) => (
                <li key={line.id} className={styles.fresh}>
                  <p className={styles.text}>{line.text}</p>
                  {line.why !== undefined && <p className={styles.why}>{line.why}</p>}
                  <div className={styles.origin}>
                    <span>{originWords(line, group)}</span>
                    <Button size="small" name={`Dismiss: ${line.text}`} onPress={() => press("dismiss", line)}>
                      Dismiss
                    </Button>
                    <Button size="small" look="primary" name={`Keep: ${line.text}`} onPress={() => press("keep", line)}>
                      Keep
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {approvedParts(lines ?? [], group).map((part) => (
          <section key={part.heading} aria-label={part.heading}>
            <h2>{part.heading}</h2>
            <ul>
              {part.lines.map((line) => (
                <li key={line.id} className={styles.line}>
                  <span>{line.text}</span>
                  <button type="button" className={styles.delete} aria-label={`Delete: ${line.text}`} title="Delete" onClick={() => press("delete", line)}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </PopupFrame>
  );
}
