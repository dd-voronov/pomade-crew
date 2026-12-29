// The foot of the screen: the last exchange with the Group Leader, and the message box.

import { type ReactElement, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { MateAnswer } from "../../mates/api";
import { Button } from "../core/Button";
import { CodeText } from "../core/CodeText";
import styles from "./MateBox.module.css";

/** The lines of the exchange that are shown. */
const LINES = 2;
const WHO = { you: "you", mate: "Group Leader" };

export type MateBoxProps = {
  mate: MateAnswer;
  onSend: (text: string) => Promise<string | undefined>;
  /** Cancels a queued message: its words, or why it was not cancelled. */
  onCancel: (id: string) => Promise<{ text: string } | { reason: string }>;
};

export function MateBox({ mate, onSend, onCancel }: MateBoxProps): ReactElement {
  const [text, setText] = useState("");
  const [cancelling, setCancelling] = useState<ReadonlySet<string>>(new Set());
  const sending = useRef(false);
  /** Words of a cancelled message that came while others were on their way. */
  const givenBack = useRef<string>(undefined);
  const field = useRef<HTMLInputElement>(null);
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const send = () => {
    if (busy || text.trim() === "") return;
    setBusy((sending.current = true));
    setRefusal(undefined);
    void onSend(text.trim()).then((said) => {
      setBusy((sending.current = false));
      setRefusal(said);
      if (said === undefined) setText(givenBack.current ?? "");
      givenBack.current = undefined;
    });
  };
  const cancel = (id: string) => {
    setCancelling((old) => new Set(old).add(id));
    setRefusal(undefined);
    void onCancel(id).then((said) => {
      if ("reason" in said) {
        setRefusal(said.reason);
        setCancelling((old) => new Set([...old].filter((each) => each !== id)));
      } else if (sending.current) givenBack.current ??= said.text;
      else setText((now) => (now.trim() === "" ? said.text : now));
    });
    field.current?.focus({ preventScroll: true });
  };
  const more = mate.exchange.slice(0, -LINES).filter(({ queued }) => queued).length;
  return (
    <div className={styles.say}>
      {more > 0 && <p className={styles.more}>{more} more queued</p>}
      {mate.exchange.slice(-LINES).map(({ who, via, text: said, waits, queued, cancel: id }, at) => (
        <div key={id ?? at}>
          <div className={styles.row}>
            <p className={styles.line} title={withoutCodeMarks(said)}>
              <b>{via ? "you, via First Mate" : WHO[who]}</b>
              <CodeText>{said}</CodeText>
            </p>
            {queued && (
              <span className={styles.queued}>
                queued
                {id !== undefined && (
                  <>
                    {" · "}
                    <button type="button" title="The Group Leader does not get this message" disabled={cancelling.has(id)} onClick={() => cancel(id)}>
                      {cancelling.has(id) ? "Cancelling…" : "Cancel"}
                    </button>
                  </>
                )}
              </span>
            )}
          </div>
          {waits !== undefined && <p className={styles.waits}>Not delivered yet. {waits}</p>}
        </div>
      ))}
      {refusal !== undefined && (
        <p className={styles.line} role="alert">
          {refusal}
        </p>
      )}
      <form
        className={styles.box}
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input ref={field} placeholder="Message the Group Leader" aria-label="Message the Group Leader" readOnly={busy} value={text} onChange={({ target }) => setText(target.value)} />
        <Button look="primary" onPress={busy ? undefined : send}>
          Send
        </Button>
      </form>
    </div>
  );
}
