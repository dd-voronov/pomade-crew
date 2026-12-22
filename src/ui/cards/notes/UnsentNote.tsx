// A comment that waits to be sent, in the card's conversation: what it is on, its words, and what can be done with it.

import type { ReactElement } from "react";

import { placeWords } from "../../../cards/notes";
import { Button } from "../../core/Button";
import { NoteField } from "./NoteBox";
import styles from "./Notes.module.css";
import type { UnsentNote as Note } from "./unsent";
import type { Notes } from "./useNotes";

export type UnsentNoteProps = { note: Note; notes: Notes; off: boolean; onSend: () => void; /** Shows its part on the card. */ onGoTo: (id: string) => void };

export function UnsentNote({ note, notes: { gone, editing, edit, leave, save, remove, point }, off, onSend, onGoTo }: UnsentNoteProps): ReactElement {
  const { id, comment, quote } = note;
  const words = quote.replace(/\s+/g, " ") || placeWords(note);
  return (
    <li className={styles.unsent} onPointerEnter={() => point(id)} onPointerLeave={() => point(undefined)}>
      {gone.has(id) ? (
        <>
          <blockquote className={styles.quote} title={quote}>
            {words}
          </blockquote>
          <p className={styles.gone}>This part is no longer in the card</p>
        </>
      ) : (
        <button type="button" className={styles.goTo} title="Show it on the card" onClick={() => onGoTo(id)}>
          <span className={styles.quote}>{words}</span>
        </button>
      )}
      {editing?.id === id ? (
        <>
          <NoteField focused words={editing.words} onWrite={(typed) => edit({ id, words: typed })} onDone={save} onSend={onSend} />
          <div className={styles.row}>
            <span />
            <Button size="small" look="ghost" onPress={leave}>
              Cancel
            </Button>
            <Button size="small" look="ghost" onPress={off ? undefined : save}>
              Save
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>{comment}</p>
          <div className={styles.row}>
            <span>Not sent</span>
            <Button size="small" look="ghost" name={`Edit: ${comment}`} onPress={off ? undefined : () => edit({ id, words: comment })}>
              Edit
            </Button>
            <Button size="small" look="ghost" name={`Remove: ${comment}`} onPress={off ? undefined : () => remove(id)}>
              Remove
            </Button>
          </div>
        </>
      )}
    </li>
  );
}
