// One card, whole. It takes the saved card and what each press does; it knows nothing of the tab around it.
// A press with no callback is drawn off, with the reason.

import { cardKind, type CardFile, type SavedCard } from "pomade-kit/cards";
import { RISK_CHART_GAP, RiskChart, riskBodyInset, riskChartBox } from "pomade-kit/cards/react";
import { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Button } from "../core/Button";
import { KindChip } from "../core/Chip";
import { fullTime, shortTime } from "../core/time";
import { afterMergeStrip } from "./body/afterMerge";
import type { CardPictures } from "./body/document";
import { hasScript } from "./body/html";
import { CardBody } from "./CardBody";
import styles from "./CardView.module.css";
import { footerButtons } from "./footer";

export const CARD_WIDTHS = [560, 800] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

export type CardViewProps = {
  saved: SavedCard;
  projectName: string;
  now: number;
  width?: CardWidth;
  /** The bytes of the pictures kept beside the card's file. */
  pictures?: CardPictures;
  /** A button of an open card, with the words of "Anything to add?". */
  onAnswer?: (answer: { button: string; words: string; revision: number }) => void;
  onOpenAgent?: () => void;
  /** Why "Open agent" is off, when it has no callback. */
  openAgentHint?: string;
  onViewFile?: (file: CardFile) => void;
  /** A press on the body's picture of this number, in the order they stand. */
  onOpenPicture?: (index: number) => void;
  onOpenLink?: (href: string) => void;
};

const NO_PICKS: [] = [];
const NOT_YET = "Crew cannot do this yet";
const CLOSED = { answered: "This card is answered", withdrawn: "The agent took this card back" };

/** The empty band under the chart's lowest dot, which the kit's own inset also lets the body use. */
const CHART_FOOT = 8;

export function CardView({ saved, projectName, now, width = 560, pictures, onAnswer, onOpenAgent, openAgentHint = NOT_YET, onViewFile, onOpenPicture, onOpenLink }: CardViewProps): ReactElement {
  const { card } = saved;
  const [words, setWords] = useState("");
  const open = saved.state === "open";
  const off = open ? NOT_YET : CLOSED[saved.state];
  const answer = open ? onAnswer : undefined;
  const said = saved.state === "answered" ? saved.answered.words : undefined;

  const { quiet, own } = footerButtons(card);
  const button = ({ id, label, look, hint }: (typeof own)[number]) => (
    <Button key={id} look={look} hint={answer ? hint : off} onPress={answer && (() => answer({ button: id, words, revision: saved.revision }))}>
      {label}
    </Button>
  );
  const strip = useMemo(() => afterMergeStrip(card), [card]);
  const { title, body, inset } = useChartInset(card.risk !== undefined);
  const { more, scroller, content } = useMoreBelow();

  return (
    <article className={styles.card} data-response-card="" style={{ width }} aria-label={card.title}>
      <header className={styles.head}>
        <KindChip kind={cardKind(card)} size="large" />
        <span className={styles.meta} title={`${card.meta} · ${projectName}`}>
          {card.meta} · {projectName}
        </span>
        <Button size="small" look="ghost" onPress={onOpenAgent} hint={onOpenAgent ? "Show the terminal of the agent that wrote this card" : openAgentHint}>
          Open agent
        </Button>
        <time className={styles.time} title={fullTime(saved.revisedAt)}>
          {shortTime(saved.revisedAt, now)}
        </time>
      </header>
      {!open && <Outcome saved={saved} now={now} />}
      <div ref={title} className={styles.titleRow} style={card.risk && { paddingRight: 20 + riskChartBox().width + RISK_CHART_GAP }}>
        <h1 className={styles.title}>{card.title}</h1>
        {card.risk && (
          <div className={styles.chart}>
            <RiskChart risk={card.risk} />
          </div>
        )}
      </div>
      <div ref={body} className={styles.bodyArea}>
        <div ref={scroller} className={styles.body} data-card-body="" tabIndex={0} role="region" aria-label="Card">
          <div ref={content}>
            <CardBody
              title={card.title}
              body={card.body}
              strip={strip}
              inset={inset}
              locked={answer === undefined}
              picks={open ? undefined : ((saved.state === "answered" ? saved.answered.answers : undefined) ?? NO_PICKS)}
              pictures={pictures}
              onOpenLink={onOpenLink}
              onOpenPicture={onOpenPicture}
            />
            {hasScript(card.body) && <p className={styles.still}>This card has drawings that move by a script. Crew shows them still.</p>}
          </div>
        </div>
        <div className={styles.fade} data-more={more || undefined} />
      </div>
      {card.files?.map((file) => (
        <div key={file.id} className={styles.file}>
          <span className={styles.fileTag}>FILE</span>
          <span className={styles.fileName} title={file.name}>
            {file.name}
          </span>
          <span className={styles.fileSize}>· {sizeWords(file.bytes)}</span>
          <Button size="small" onPress={onViewFile && (() => onViewFile(file))} hint={onViewFile ? undefined : NOT_YET}>
            View
          </Button>
        </div>
      ))}
      {(said !== undefined || (open && card.actions.length > 0)) && (
        <div className={styles.comment}>
          <textarea
            rows={1}
            placeholder="Anything to add?"
            aria-label="Anything to add?"
            disabled={answer === undefined}
            title={answer ? undefined : off}
            value={said ?? words}
            onChange={(event) => setWords(event.target.value)}
          />
        </div>
      )}
      <footer className={styles.actions}>
        {quiet.map(button)}
        <span className={styles.spacer} />
        {own.map(button)}
      </footer>
    </article>
  );
}

/** What became of a card that waits no more, and when. */
function Outcome({ saved, now }: { saved: Exclude<SavedCard, { state: "open" }>; now: number }): ReactElement {
  const at = saved.state === "answered" ? saved.answered.at : saved.withdrawn.at;
  return (
    <div className={styles.outcome}>
      <span>
        {saved.state === "answered" ? (
          <>
            You chose <strong>{saved.answered.button.label}</strong>
          </>
        ) : (
          <>
            <strong>Withdrawn</strong> by the agent{saved.withdrawn.reason ? `: ${saved.withdrawn.reason}` : ""}
          </>
        )}
      </span>
      <time className={styles.time} title={fullTime(at)}>
        {shortTime(at, now)}
      </time>
    </div>
  );
}

const sizeWords = (bytes: number): string => (bytes < 1000 ? `${bytes} B` : bytes < 1_000_000 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** The room the chart takes from the body: from the body's top to the chart's foot, however tall the title is. */
function useChartInset(charted: boolean) {
  const title = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(riskBodyInset().height);
  useLayoutEffect(() => {
    if (!charted || !title.current) return;
    const measure = () => {
      if (!title.current || !body.current) return;
      const chartFoot = title.current.getBoundingClientRect().top + parseFloat(getComputedStyle(title.current).paddingTop) + riskChartBox().height;
      setHeight(Math.max(0, Math.ceil(chartFoot - CHART_FOOT - body.current.getBoundingClientRect().top)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(title.current);
    return () => observer.disconnect();
  }, [charted]);
  const { width } = riskBodyInset();
  return { title, body, inset: charted ? { width, height } : undefined };
}

/** Whether the body goes on below what is seen: then its last lines fade out. */
function useMoreBelow() {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const box = scroller.current;
    if (!box || !content.current) return;
    const look = () => setMore(box.scrollHeight - box.scrollTop - box.clientHeight > 1);
    const observer = new ResizeObserver(look);
    observer.observe(box);
    observer.observe(content.current);
    box.addEventListener("scroll", look, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", look);
    };
  }, []);
  return { more, scroller, content };
}
