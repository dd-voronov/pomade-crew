// The small box in which a comment on a part of the card is written, under that part. Its keys are Infinitary's
// (`src/renderer/src/cards/`, "Pointing at a card"): Enter keeps the comment, Cmd+Enter sends at once.

import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";

import { COMMENT_MAX } from "../../../cards/notes";
import { Button } from "../../core/Button";
import styles from "./Notes.module.css";
import type { OpenBox } from "./useNotes";

/** The room the box keeps to the edges of the card's text, and to the part it is about. */
const EDGE = 8;
const GAP = 8;

export type NoteBoxProps = {
  box: OpenBox;
  /** What scrolls the card's body: the box stays beside what is seen of the part. */
  scroller: { readonly current: HTMLElement | null };
  onWrite: (words: string) => void;
  onAdd: () => void;
  onSend: () => void;
  onCancel: () => void;
};

export function NoteBox({ box, scroller, onWrite, onAdd, onSend, onCancel }: NoteBoxProps): ReactElement {
  const { part, place, frame, words } = box;
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const lastBox = useRef(place.box);
  if (place.box) lastBox.current = place.box;
  const [at, setAt] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const stand = () => {
      const [own, seen] = [form.current, scroller.current?.getBoundingClientRect()];
      // The box lies in the card, so it goes where the card goes: beside another popup, to the other side, along with a drag.
      const card = own?.offsetParent;
      if (!own || !seen || !card) return;
      const whole = card.getBoundingClientRect();
      const from = frame.getBoundingClientRect();
      const { x, y, height } = lastBox.current ?? { x: 0, y: 0, height: 0 };
      const within = (edge: number) => Math.min(Math.max(edge, seen.top), seen.bottom);
      const under = within(from.top + y + height) + GAP;
      const over = within(from.top + y) - GAP - own.offsetHeight;
      const lowest = whole.bottom - EDGE - own.offsetHeight;
      const left = Math.max(whole.left + EDGE, Math.min(from.left + x, seen.right - own.offsetWidth - EDGE));
      const top = under <= lowest ? under : Math.max(whole.top + EDGE, Math.min(over, lowest));
      setAt({ left: left - whole.left - card.clientLeft, top: top - whole.top - card.clientTop });
    };
    stand();
    const body = scroller.current;
    const observer = new ResizeObserver(stand);
    for (const each of [form.current, form.current?.offsetParent, body, frame]) if (each) observer.observe(each);
    body?.addEventListener("scroll", stand, { passive: true });
    window.addEventListener("resize", stand);
    return () => {
      observer.disconnect();
      body?.removeEventListener("scroll", stand);
      window.removeEventListener("resize", stand);
    };
  }, [place, frame, scroller]);
  // The box is not hidden before it has its place: a hidden field takes no focus.
  useEffect(() => field.current?.focus({ preventScroll: true }), [part]);
  return (
    <form
      ref={form}
      className={styles.box}
      aria-label="Comment on this part"
      style={at ?? { left: 0, top: 0, opacity: 0 }}
      onSubmit={(event) => {
        event.preventDefault();
        onAdd();
      }}
    >
      <NoteField ref={field} words={words} onWrite={onWrite} onDone={onAdd} onSend={onSend} />
      <div className={styles.buttons}>
        <Button size="small" look="ghost" onPress={onCancel}>
          Cancel
        </Button>
        <Button size="small" look="primary" hint="Enter" onPress={onAdd}>
          Add
        </Button>
      </div>
    </form>
  );
}

export type NoteFieldProps = { ref?: { current: HTMLTextAreaElement | null }; words: string; onWrite: (words: string) => void; onDone: () => void; onSend: () => void; focused?: boolean };

/** Where a comment's words are typed. Enter is done with it, unless an input method is choosing a word. */
export function NoteField({ ref, words, onWrite, onDone, onSend, focused }: NoteFieldProps): ReactElement {
  return (
    <textarea
      ref={ref}
      className={styles.field}
      maxLength={COMMENT_MAX}
      placeholder="Write a comment"
      aria-label="Your comment"
      autoFocus={focused}
      value={words}
      onFocus={({ target }) => target.setSelectionRange(target.value.length, target.value.length)}
      onChange={({ target }) => onWrite(target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (event.metaKey || event.ctrlKey) onSend();
        else onDone();
      }}
    />
  );
}
