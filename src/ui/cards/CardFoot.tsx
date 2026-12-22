// What an open card ends in: the field for the user's words on a line of its own, the card's buttons, and Chat, which
// sends without a choice. It is under the card's text, or at the foot of the conversation.

import type { ReactElement, ReactNode } from "react";

import type { CardLine } from "../../cards/api";
import { COMMENT_MAX, type CardNote, saidPieces } from "../../cards/notes";
import { Button } from "../core/Button";
import { ChatIcon } from "../core/icons";
import styles from "./CardFoot.module.css";
import { whoSaid } from "./Conversation";

export const plural = (count: number, what: string): string => `${count} ${what}${count === 1 ? "" : "s"}`;

/** What goes along whichever button is pressed. */
const carryWords = (typed: boolean, unsent: number): string => (unsent === 0 ? "" : `${typed ? "Your message and " : ""}${plural(unsent, "comment")} ${typed || unsent > 1 ? "go" : "goes"} with any button`);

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
  buttons: readonly ReactElement[];
  onSend: () => void;
};

export function CardFoot({ field, above, words, onWrite, off, unsent, note, buttons, onSend }: CardFootProps): ReactElement {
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
      <div className={styles.actions}>
        {buttons.slice(0, -1)}
        <span>
          {buttons.at(-1)}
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
        </span>
      </div>
    </footer>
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
