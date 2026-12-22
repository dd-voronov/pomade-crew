// The foot of the screen: the crewmates that were cut off, the last exchange with the first mate, and the message box.

import { type ReactElement, useState } from "react";

import { Button } from "../core/Button";
import type { MateAnswer } from "./laterCalls";
import styles from "./MateBox.module.css";

/** The lines of the exchange that are shown. */
const LINES = 2;
const WHO = { you: "you", mate: "first mate" };

export function CutOff({ count, onContinue }: { count: number; onContinue: () => Promise<string | undefined> }): ReactElement {
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const press = () => {
    setBusy(true);
    void onContinue().then((said) => {
      setBusy(false);
      setRefusal(said);
    });
  };
  return (
    <section className={styles.cutOff} aria-label="Cut off">
      <div>
        {count === 1 ? "1 crewmate was" : `${count} crewmates were`} cut off when Pomade quit.
        <small role={refusal === undefined ? undefined : "alert"}>{refusal ?? "Their work is kept. Each one first checks what it already did. Those you paused or stopped stay so."}</small>
      </div>
      <Button look="primary" onPress={busy ? undefined : press}>
        Continue all
      </Button>
    </section>
  );
}

export function MateBox({ mate, onSend }: { mate: MateAnswer | "absent"; onSend: (text: string) => Promise<string | undefined> }): ReactElement {
  const [text, setText] = useState("");
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const absent = mate === "absent";
  const send = () => {
    if (absent || busy || text.trim() === "") return;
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
      {absent ? (
        <p className={styles.line}>The first mate is not there yet, so it cannot be written to.</p>
      ) : (
        mate.exchange.slice(-LINES).map(({ who, text: said }, at) => (
          <p key={at} className={styles.line} title={said}>
            <b>{WHO[who]}</b>
            {said}
          </p>
        ))
      )}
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
        <input placeholder="Message the first mate" aria-label="Message the first mate" disabled={absent} readOnly={busy} value={text} onChange={({ target }) => setText(target.value)} />
        <Button look="primary" onPress={absent || busy ? undefined : send}>
          Send
        </Button>
      </form>
    </div>
  );
}
