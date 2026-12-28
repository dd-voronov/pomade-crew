// What was said on a card, oldest first, and under it the comments that wait to be sent. How it keeps the reader's
// place is Infinitary's (`CardThread.tsx`).

import type { CardMessageWho } from "pomade-kit/cards";
import { type ReactElement, useLayoutEffect, useRef } from "react";

import type { CardFileLink, CardLine } from "../../cards/api";
import { saidPieces } from "../../cards/notes";
import { fullTime, shortTime } from "../core/time";
import styles from "./Conversation.module.css";
import { Linked, type OnOpenFile } from "./Linked";
import noteStyles from "./notes/Notes.module.css";
import { UnsentNote, type UnsentNoteProps } from "./notes/UnsentNote";
import { picksOf } from "./picksWords";
import { Picks, SentFiles } from "./SentFiles";

/** This near its foot the list follows what is new. */
const FOOT = 24;

export const whoSaid = (who: CardMessageWho, isMates: boolean): string => ({ captain: "you", crewmate: isMates ? "leader" : "crew", firstmate: "leader", host: "app" })[who];

export type ConversationProps = Omit<UnsentNoteProps, "note"> & {
  lines: readonly CardLine[];
  /** The card is a Group Leader's own. */
  isMates: boolean;
  now: number;
  links: readonly CardFileLink[];
  onOpenFile: OnOpenFile;
  /** What the card asks, by the name of each question. */
  questions: ReadonlyMap<string, string | null>;
  /** Opens a file that went with a line, by the line's number and the file's place in it. */
  onOpenSent: (line: number, at: number) => void;
  /** The words the user looks for in the card; "" for none. */
  sought: string;
  /** What goes on with the last message, in quiet words. */
  after?: string | undefined;
};

export function Conversation({ lines, isMates, now, links, onOpenFile, questions, onOpenSent, sought, after, ...unsent }: ConversationProps): ReactElement {
  const list = useRef<HTMLDivElement>(null);
  const atFoot = useRef(true);
  const drawn = useRef(0);
  const count = lines.length;
  const isOwn = lines.at(-1)?.who === "captain";
  useLayoutEffect(() => {
    const box = list.current;
    const first = box?.querySelectorAll("[data-who]")[drawn.current];
    // New lines taller than the list start at the first of them; the browser stops at the foot by itself.
    if (box && first instanceof HTMLElement && (atFoot.current || isOwn)) box.scrollTop = drawn.current === 0 ? box.scrollHeight : first.offsetTop;
    drawn.current = count;
  }, [count, isOwn]);
  const { notes } = unsent.notes;
  const waiting = useRef(notes.length);
  useLayoutEffect(() => {
    const box = list.current;
    if (box && notes.length > waiting.current) box.scrollTop = box.scrollHeight;
    waiting.current = notes.length;
  }, [notes.length]);
  return (
    <div ref={list} className={styles.list} role="region" aria-label="Messages" tabIndex={0} onScroll={({ currentTarget: box }) => (atFoot.current = box.scrollHeight - box.scrollTop - box.clientHeight <= FOOT)}>
      <div role="log" aria-label="Conversation" data-seek="">
        {lines.map(({ number, who, text, at, files = [], picks = [] }) => {
          const pieces = text === "" ? [] : who === "captain" ? saidPieces(text) : [{ quoted: false as const, text }];
          const settings = picksOf(picks, questions);
          return (
            <div key={number} className={styles.message} data-who={who}>
              <b>{whoSaid(who, isMates)}</b>
              <div>
                {pieces.map((piece, index) =>
                  piece.quoted ? (
                    <blockquote key={index} className={noteStyles.quote} title={[piece.place, piece.text].filter((part) => part !== "").join("\n")}>
                      {piece.text.replace(/\s+/g, " ") || piece.place}
                    </blockquote>
                  ) : (
                    <p key={index}>
                      <Linked text={piece.text} links={links} onOpenFile={onOpenFile} />
                      {index === pieces.length - 1 && <time title={fullTime(at)}>{shortTime(at, now)}</time>}
                    </p>
                  ),
                )}
                {files.length > 0 && <SentFiles files={files} onOpen={(file) => onOpenSent(number, file)} />}
                {text === "" && (
                  <p className={styles.alone}>
                    <time title={fullTime(at)}>{shortTime(at, now)}</time>
                  </p>
                )}
                {settings.length > 0 && <Picks picks={settings} sought={sought} />}
              </div>
            </div>
          );
        })}
      </div>
      {after !== undefined && (
        <p className={styles.after} role="status">
          {after}
        </p>
      )}
      {notes.length > 0 && (
        <ul className={styles.unsent} aria-label="Comments not sent">
          {notes.map((note) => (
            <UnsentNote key={note.id} note={note} {...unsent} />
          ))}
        </ul>
      )}
    </div>
  );
}
