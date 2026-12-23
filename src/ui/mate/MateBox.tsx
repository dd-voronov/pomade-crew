// The foot of the screen: who was cut off, the last exchange with the first mate, and the message box.

import { type ReactElement, useState } from "react";

import type { MateAnswer } from "../../mates/api";
import { Button } from "../core/Button";
import styles from "./MateBox.module.css";

/** The lines of the exchange that are shown. */
const LINES = 2;
const WHO = { you: "you", mate: "first mate" };

/** Who was cut off; undefined for nobody. */
export function cutOffWords(crewmates: number, mate: boolean): { who: string; what: string } | undefined {
  if (crewmates === 0 && !mate) return undefined;
  const crew = crewmates === 1 ? "1 crewmate" : `${crewmates} crewmates`;
  const who = crewmates === 0 ? "The first mate was" : mate ? `${crew} and the first mate were` : `${crew} ${crewmates === 1 ? "was" : "were"}`;
  return {
    who: `${who} cut off when Pomade quit.`,
    what: crewmates === 0 ? "Its conversation is kept. It first checks what it already did." : "Their work is kept. Each one first checks what it already did. Those you paused or stopped stay so.",
  };
}

export function CutOff({ words, onContinue }: { words: { who: string; what: string }; onContinue: () => Promise<string | undefined> }): ReactElement {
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
        {words.who}
        <small role={refusal === undefined ? undefined : "alert"}>{refusal ?? words.what}</small>
      </div>
      <Button look="primary" onPress={busy ? undefined : press}>
        Continue all
      </Button>
    </section>
  );
}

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
          <p className={styles.line} title={said}>
            <b>{WHO[who]}</b>
            {said}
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
