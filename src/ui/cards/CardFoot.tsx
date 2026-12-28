// What an open card ends in: the field for the user's words on a line of its own, the card's buttons, and Chat, which
// sends without a choice. It is under the card's text, or at the foot of the conversation.

import { type ReactElement, type ReactNode, useLayoutEffect, useRef, useState } from "react";

import type { CardLine } from "../../cards/api";
import { COMMENT_MAX, type CardNote, saidPieces } from "../../cards/notes";
import { Button } from "../core/Button";
import { ChatIcon } from "../core/icons";
import styles from "./CardFoot.module.css";
import { whoSaid } from "./Conversation";
import { footLines } from "./footLines";

export const plural = (count: number, what: string): string => `${count} ${what}${count === 1 ? "" : "s"}`;

/** What goes along whichever button is pressed. */
const carryWords = (typed: boolean, unsent: number): string => (unsent === 0 ? "" : `${typed ? "Your message and " : ""}${plural(unsent, "comment")} ${typed || unsent > 1 ? "go" : "goes"} with any button`);

/** `wayOut`: with what sends when there is no room for one line. */
export type FootButton = { id: string; wayOut: boolean; button: ReactElement };

export type CardFootProps = {
  field: { current: HTMLTextAreaElement | null };
  above: ReactNode;
  words: string;
  onWrite: (words: string) => void;
  off: boolean;
  /** How many comments wait. */
  unsent: number;
  /** What holds a button back; "" for nothing. */
  note: string;
  /** How far the user is with the card's questions. */
  count: ReactNode;
  buttons: readonly FootButton[];
  onSend: () => void;
};

export function CardFoot({ field, above, words, onWrite, off, unsent, note, count, buttons, onSend }: CardFootProps): ReactElement {
  const typed = words.trim() !== "";
  return (
    <footer className={styles.foot}>
      {above}
      <textarea
        ref={field}
        rows={1}
        placeholder="Anything to add?"
        aria-label="Anything to add?"
        readOnly={off}
        maxLength={COMMENT_MAX}
        value={words}
        onChange={(event) => onWrite(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!off) onSend();
        }}
      />
      <p className={styles.line} role="status">
        {[carryWords(typed, unsent), note].filter((part) => part !== "").join(" · ")}
      </p>
      {count}
      <Actions
        buttons={buttons}
        send={
          <Button look={unsent > 0 ? "primary" : typed ? "lit" : "ghost"} hint="Send without choosing" onPress={off ? undefined : onSend}>
            {unsent > 0 ? (
              `Send ${plural(unsent, "comment")}`
            ) : (
              <>
                <ChatIcon />
                Chat
              </>
            )}
          </Button>
        }
      />
    </footer>
  );
}

/** The buttons on one line, or parted as `footLines` says: the author's, then the ways out and what sends. */
function Actions({ buttons, send }: { buttons: readonly FootButton[]; send: ReactElement }): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  useLayoutEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry?.contentRect.width ?? 0));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  // A button is as wide wherever it stands. One that is not shown has no width.
  useLayoutEffect(() => {
    if (!box.current || box.current.clientWidth === 0) return;
    const found = Object.fromEntries([...box.current.querySelectorAll<HTMLElement>("[data-foot]")].map((each) => [each.dataset.foot ?? "", each.getBoundingClientRect().width]));
    setWidths((had) => (JSON.stringify(found) === JSON.stringify(had) ? had : found));
    setRoom(box.current.getBoundingClientRect().width);
  }, [buttons, send]);

  const sends: FootButton = { id: "", wayOut: true, button: send };
  const inOneLine = [...buttons, sends];
  const authors = buttons.filter(({ wayOut }) => !wayOut);
  const parted = [...authors, ...buttons.filter(({ wayOut }) => wayOut), sends];
  const lines = room === 0 ? [parted.length] : footLines(parted.map(({ id }) => widths[id] ?? 0), authors.length, room);
  const ends = new Set(lines.slice(0, -1).map((_, at) => lines.slice(0, at + 1).reduce((sum, count) => sum + count, 0)));
  return (
    <div ref={box} className={styles.actions}>
      {(lines.length > 1 ? parted : inOneLine).flatMap(({ id, button }, at) => [
        ...(ends.has(at) ? [<i key={`before ${id}`} />] : []),
        <span key={id} data-foot={id}>
          {button}
        </span>,
      ])}
    </div>
  );
}

/** A hidden conversation in one line: who said the last thing, and what; a press shows it. */
export function Cue({ last, unsent, isMates, onShow }: { last: CardLine | undefined; unsent: readonly CardNote[]; isMates: boolean; onShow: () => void }): ReactElement {
  const waits = unsent.at(-1);
  const said = last?.who === "captain" ? saidPieces(last.text)
          .filter(({ quoted }) => !quoted)
          .at(-1)?.text : last?.text;
  return (
    <button type="button" className={styles.cue} title="Show the conversation" onClick={onShow}>
      <b>{waits || !last ? "you" : whoSaid(last.who, isMates)}</b>
      <span>{waits?.comment ?? said}</span>
      <i>{waits ? `${unsent.length} not sent` : "Show"}</i>
    </button>
  );
}
