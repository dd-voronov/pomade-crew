// What merges into main without the Owner, in the group's popup: one choice for the group, made here alone.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";
import { type ReactElement, useCallback, useId, useRef, useState } from "react";

import { APP_ID } from "../../app";
import { MERGE_ALONE_CHANGED, MERGE_ALONE_METHODS, type MergeAlone, type MergeAloneAnswer, type MergeAloneParams } from "../../engine/mergeAlone";
import { useLoaded } from "../core/backend";
import page from "../settings/SettingsPage.module.css";
import { act } from "./crewCalls";
import styles from "./MergeAlone.module.css";

const CHOICES: readonly [MergeAlone, name: string, about: string][] = [
  ["nothing", "Nothing", "You press Merge on every card."],
  ["low", "Low-risk only", "A change rated low on everything merges by itself; every other one asks you."],
  ["everything", "Everything", "Every change merges by itself, whatever its risk."],
];
const HOLDS_FOR = "It holds for merges into main, of team leads and of single crewmates. A crewmate of a team lead merges into its lead’s branch; its lead decides that.";
const STILL_ASKS = "You are told of each such merge afterwards. A direction that says “ask me” still asks, and a team lead still waits for your “I have tested it”.";

const never = (): boolean => false;
const ALSO = [MERGE_ALONE_CHANGED];

/** Why it was not changed, a sentence; undefined once it holds. */
const write = (host: HostClient, groupId: string, choice: MergeAlone): Promise<string | undefined> =>
  act("Nothing was changed", async () => {
    try {
      await host.apps.call<JsonValue>(APP_ID, MERGE_ALONE_METHODS.write, { groupId, choice });
      return undefined;
    } catch (error) {
      // The group's settings file cannot be written, and the backend says why.
      if (error instanceof HostError && error.code === "io-error") return `Nothing was changed: ${error.message}`;
      throw error;
    }
  });

export function MergeAloneChoice({ host, groupId }: { host: HostClient; groupId: string }): ReactElement {
  const heading = useId();
  /** Shown from the press on, until the choice is read again with nothing left to save. */
  const [pressed, setPressed] = useState<MergeAlone>();
  const [refusal, setRefusal] = useState<string>();
  /** The newest press that is still to be saved. One is saved at a time, so an older one never lands last. */
  const waiting = useRef<MergeAlone>(undefined);
  const saving = useRef(false);
  const presses = useRef(0);
  const load = useCallback(async () => {
    const before = saving.current ? undefined : presses.current;
    const answer = (await host.apps.call<JsonValue>(APP_ID, MERGE_ALONE_METHODS.read, { groupId } satisfies MergeAloneParams)) as MergeAloneAnswer;
    if (before === presses.current) setPressed(undefined);
    return answer;
  }, [host, groupId]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, ALSO);

  const choose = async (choice: MergeAlone): Promise<void> => {
    waiting.current = choice;
    presses.current += 1;
    setPressed(choice);
    setRefusal(undefined);
    if (saving.current) return;
    saving.current = true;
    const take = (): MergeAlone | undefined => {
      const next = waiting.current;
      waiting.current = undefined;
      return next;
    };
    const isNewer = (): boolean => waiting.current !== undefined;
    for (let next = take(); next !== undefined; next = take()) {
      const said = await write(host, groupId, next);
      // A newer choice is on its way, and says itself whether it was saved.
      if (said === undefined || isNewer()) continue;
      setPressed(undefined);
      setRefusal(said);
    }
    saving.current = false;
    reload();
  };

  const now = loaded.status === "ready" ? loaded.value : undefined;
  const choice = pressed ?? now?.choice;
  const problem = refusal ?? (pressed === undefined ? now?.problem : undefined);
  return (
    <>
      <h2 id={heading}>What merges without you</h2>
      <div className={`${page.choices} ${styles.merges}`} role="radiogroup" aria-labelledby={heading}>
        {CHOICES.map(([id, name, about]) => (
          <label key={id} className={page.choice}>
            <input type="radio" name={heading} disabled={choice === undefined} checked={choice === id} onChange={() => void choose(id)} />
            <span>
              <b>{name}</b>
              <small>{about}</small>
            </span>
          </label>
        ))}
      </div>
      {problem != null && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
      <p className={styles.under}>{choice === undefined || choice === "nothing" ? HOLDS_FOR : STILL_ASKS}</p>
    </>
  );
}
