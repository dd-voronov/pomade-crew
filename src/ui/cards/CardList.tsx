// The list "Waiting on you": what it shows and what a press does come as props, so any screen can hold it.

import type { CardKind } from "pomade-kit/cards";
import type { ReactElement, ReactNode } from "react";

import type { CardNews } from "../../cards/api";

import { KindChip } from "../core/Chip";
import { CaretIcon, ChevronIcon, WarningIcon } from "../core/icons";
import { fullTime, shortTime } from "../core/time";
import styles from "./CardList.module.css";
import { newsLook, waitsForContinue } from "./news";

/** A card's row, or the row of a card file Crew cannot read. `path` names the row, `cardId` the card it opens. */
export type ListedCard = { path: string; cardId: string } & (
  | {
      status: "ok";
      kind: CardKind;
      title: string;
      /** The agent that wrote it; undefined until it is known. */
      by?: string | undefined;
      /** When it was written, or closed. */
      at: number;
      unread: boolean;
      withdrawn: boolean;
      /** Crew itself put it up. */
      byCrew?: boolean | undefined;
      news?: CardNews | null | undefined;
    }
  | { status: "newer" | "broken" }
);

export type CardListProps = {
  open: ListedCard[];
  answered: ListedCard[];
  answeredShown: boolean;
  onAnsweredShown: (shown: boolean) => void;
  /** The card open elsewhere on the screen: its row is lit. */
  openCardId?: string | undefined;
  /** One sentence in place of the open cards: that there are none, or that they cannot be read now. */
  message?: string | undefined;
  now: number;
  onOpen: (cardId: string) => void;
  /** Over the cards. */
  above?: ReactNode;
  /** What stands at the end of the head. */
  tools?: ReactNode;
  /** For a screen that has the title and the count elsewhere: no head, and rows with more air. */
  roomy?: boolean;
};

export function CardList({ open, answered, answeredShown, onAnsweredShown, openCardId, message, now, onOpen, above, tools, roomy = false }: CardListProps): ReactElement {
  const rows = (cards: ListedCard[]) => (
    <ul className={styles.rows}>
      {cards.map((card) => (
        <li key={card.path}>
          <Row card={card} roomy={roomy} lit={card.cardId === openCardId} now={now} onOpen={() => onOpen(card.cardId)} />
        </li>
      ))}
    </ul>
  );
  const newsOf = (card: ListedCard) => (card.status === "ok" ? card.news : undefined);
  // What was answered and waits stands before what is done.
  const inFold = [...answered.filter((card) => newsOf(card)?.is === "waits"), ...answered.filter((card) => newsOf(card)?.is !== "waits")];
  const wait = answered.filter((card) => waitsForContinue(newsOf(card))).length;
  return (
    <section className={styles.list} data-roomy={roomy || undefined} aria-label="Cards">
      {!roomy && (
        <header className={styles.head}>
          <h1>Waiting on you</h1>
          {open.length > 0 && <span className={styles.counter}>{open.length}</span>}
          <span className={styles.tools}>{tools}</span>
        </header>
      )}
      <div className={styles.scroll}>
        {above}
        {message !== undefined && <p className={styles.message}>{message}</p>}
        {open.length > 0 && rows(open)}
        {answered.length > 0 && (
          <>
            <button type="button" className={styles.fold} aria-expanded={answeredShown} onClick={() => onAnsweredShown(!answeredShown)}>
              {roomy ? <ChevronIcon /> : <CaretIcon />}
              <span>Answered</span>
              {wait > 0 && (
                <span className={styles.foldWait} title="Answers that wait for Continue">
                  {wait} {wait === 1 ? "waits" : "wait"}
                </span>
              )}
              <span className={styles.count}>{answered.length}</span>
            </button>
            {answeredShown && rows(inFold)}
          </>
        )}
      </div>
    </section>
  );
}

function Row({ card, roomy, lit, now, onOpen }: { card: ListedCard; roomy: boolean; lit: boolean; now: number; onOpen: () => void }): ReactElement {
  const current = lit ? "true" : undefined;
  if (card.status !== "ok") {
    const file = card.path.slice(card.path.lastIndexOf("/") + 1);
    return (
      <button type="button" className={styles.row} aria-current={current} onClick={onOpen}>
        <span className={styles.dot} />
        <span className={styles.lines}>
          <span className={styles.first}>
            <span className={styles.warning}>
              <WarningIcon />
            </span>
            <span className={styles.title}>{card.status === "broken" ? "Unreadable card file" : "Written by a newer Crew"}</span>
          </span>
          <span className={styles.second}>
            <span className={`${styles.by} ${styles.file}`} title={file}>
              {file}
            </span>
          </span>
        </span>
      </button>
    );
  }
  const look = card.news ? newsLook(card.news, now) : undefined;
  const from = [...(card.withdrawn ? ["Withdrawn"] : []), ...(card.by === undefined ? [] : [card.by])].join(" · ");
  return (
    <button type="button" className={styles.row} aria-current={current} data-ended={card.news?.is === "ended" || undefined} data-unread={card.unread || undefined} onClick={onOpen}>
      <span className={styles.dot} role={card.unread ? "img" : undefined} aria-label={card.unread ? "Unread" : undefined} />
      <span className={styles.lines}>
        <span className={styles.first}>
          {card.byCrew ? (
            <span className={styles.warning} role="img" aria-label="From Crew itself">
              <WarningIcon />
            </span>
          ) : (
            <KindChip kind={card.kind} size={roomy ? "medium" : "regular"} />
          )}
          <span className={styles.title} title={card.title}>
            {card.title}
          </span>
        </span>
        <span className={styles.second}>
          <span className={styles.by} title={look ? `${look.word} · ${from}` : card.by}>
            {look && (
              <>
                <span className={styles.word} data-tone={look.tone}>
                  {look.word}
                </span>
                {from !== "" && " · "}
              </>
            )}
            {from}
          </span>
          <span className={styles.time} title={fullTime(card.at)}>
            {shortTime(card.at, now)}
          </span>
        </span>
      </span>
    </button>
  );
}
