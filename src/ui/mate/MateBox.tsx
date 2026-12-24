// The foot of the screen: the last exchange with the first mate, and the message box.

import { type ReactElement, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { MateAnswer } from "../../mates/api";
import { Button } from "../core/Button";
import { CodeText } from "../core/CodeText";
import styles from "./MateBox.module.css";

/** The lines of the exchange that are shown. */
const LINES = 2;
const WHO = { you: "you", mate: "first mate" };

export function MateBox({ mate, onSend }: { mate: MateAnswer; onSend: (text: string) => Promise<string | undefined> }): ReactElement {
  const [text, setText] = useState("");
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const send = () => {
    if (busy || text.trim() === "") return;
    setBusy(true);
    setRefusal(undefined);
    void onSend(text.trim()).then((said) => {
      setBusy(false);
      setRefusal(said);
      if (said === undefined) setText("");
    });
  };
  return (
    <div className={styles.say}>
      {mate.exchange.slice(-LINES).map(({ who, text: said, waits }, at) => (
        <div key={at}>
          <p className={styles.line} title={withoutCodeMarks(said)}>
            <b>{WHO[who]}</b>
            <CodeText>{said}</CodeText>
          </p>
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
        <input placeholder="Message the first mate" aria-label="Message the first mate" readOnly={busy} value={text} onChange={({ target }) => setText(target.value)} />
        <Button look="primary" onPress={busy ? undefined : send}>
          Send
        </Button>
      </form>
    </div>
  );
}
