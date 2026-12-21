// One card, whole. It takes the saved card and what each press does; it knows nothing of the tab around it.

import { type CardAnswer, cardKind, type CardFile, type SavedCard } from "pomade-kit/cards";
import { RISK_CHART_GAP, RiskChart, riskBodyInset, riskChartBox } from "pomade-kit/cards/react";
import { type ReactElement, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { AgentReach, CardDelivery } from "../../cards/api";
import { Button } from "../core/Button";
import { KindChip } from "../core/Chip";
import { Menu } from "../core/Menu";
import { fullTime, shortTime } from "../core/time";
import { afterMergeStrip } from "./body/afterMerge";
import type { BodyReading } from "./body/bridge";
import type { CardPictures } from "./body/document";
import { hasControls, hasScript } from "./body/html";
import { CardBody, type CardBodyHandle, type Point } from "./CardBody";
import styles from "./CardView.module.css";
import { type FooterButton, footerButtons } from "./footer";

export const CARD_WIDTHS = [560, 800] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

/** What the user has given a card and not sent. */
export type CardDraft = { words: string; answers: CardAnswer[] };

export type GivenAnswer = { button: string; words: string; answers: CardAnswer[]; revision: number };

/** Undefined once it is done, else why it is not, in a sentence for the user. */
type Refusal = string | undefined;

export type CardViewProps = {
  saved: SavedCard;
  projectName: string;
  now: number;
  width?: CardWidth;
  /** The bytes of the pictures kept beside the card's file. */
  pictures?: CardPictures;
  /** Where the answer is on its way to the agent; null when nothing was sent. */
  delivery: CardDelivery | null;
  /** What was given before, when the card was last on the screen. */
  draft?: CardDraft | undefined;
  /** After each change; undefined once there is nothing left to send. */
  onDraft?: (draft: CardDraft | undefined) => void;
  /** A button of an open card. The buttons take no other press until the card has changed. */
  onAnswer: (answer: GivenAnswer) => Promise<Refusal>;
  agent: AgentReach;
  onOpenAgent: () => Promise<Refusal>;
  /** Without it a file's "View" is off. */
  onViewFile?: (file: CardFile) => void;
  /** A press on a kept picture, by its `src` in the body. */
  onOpenPicture: (src: string) => void;
  onOpenPictureInTab: (src: string) => void;
  onOpenLink?: (href: string) => void;
};

const NO_PICKS: [] = [];
const NOTHING_ASKED: BodyReading = { answers: [], unanswered: 0 };
const CLOSED = { answered: "This card is answered", withdrawn: "The agent took this card back" };
/** The most "Anything to add?" takes, and the most a card's answers may weigh: Infinitary's. */
const WORDS_MAX = 4000;
const ANSWERS_MAX_BYTES = 64 * 1024;

/** The empty band under the chart's lowest dot, which the kit's own inset also lets the body use. */
const CHART_FOOT = 8;
/** What is kept clear around a part of the body that is scrolled to: the fade's height. */
const REVEAL_AIR = 40;

export function CardView({
  saved,
  projectName,
  now,
  width = 560,
  pictures,
  delivery,
  draft,
  onDraft,
  onAnswer,
  agent,
  onOpenAgent,
  onViewFile,
  onOpenPicture,
  onOpenPictureInTab,
  onOpenLink,
}: CardViewProps): ReactElement {
  const { card, revision } = saved;
  const open = saved.state === "open";
  const said = saved.state === "answered" ? saved.answered.words : undefined;
  const [words, setWords] = useState(draft?.words ?? "");
  const [reading, setReading] = useState<BodyReading>({ answers: draft?.answers ?? [], unanswered: 0 });
  /** Why the last press did nothing. */
  const [refusal, setRefusal] = useState<Refusal>();
  const [sending, setSending] = useState(false);
  /** The revision whose answer was taken: its buttons stay off until the card's new state is here. */
  const [taken, setTaken] = useState<number>();
  const [menu, setMenu] = useState<{ src: string; at: Point }>();
  const pressed = useRef(false);
  const bodyFrame = useRef<CardBodyHandle>(null);
  const done = !open || taken === revision;

  useEffect(() => {
    onDraft?.(done ? undefined : { words, answers: reading.answers });
  }, [onDraft, done, words, reading]);

  const answerWith = async ({ id, waits }: FooterButton): Promise<void> => {
    setRefusal(undefined);
    const read = hasControls(card.body) ? await bodyFrame.current?.read() : NOTHING_ASKED;
    if (!read) return setRefusal("The card’s questions could not be read, so nothing was sent. Press again.");
    if (waits && read.unanswered > 0) return bodyFrame.current?.showUnanswered();
    if (new TextEncoder().encode(JSON.stringify(read.answers)).byteLength > ANSWERS_MAX_BYTES) return setRefusal("These answers are too long to send. Shorten them and press again.");
    setSending(true);
    const refused = await onAnswer({ button: id, words: words.trim(), answers: read.answers, revision });
    setSending(false);
    if (refused === undefined) setTaken(revision);
    else setRefusal(refused);
  };
  const press = (button: FooterButton) => {
    if (pressed.current) return;
    pressed.current = true;
    void answerWith(button).finally(() => (pressed.current = false));
  };
  const openAgent = async () => {
    setRefusal(undefined);
    setRefusal(await onOpenAgent());
  };

  const { quiet, own } = footerButtons(card);
  const off = open ? "Your answer is being sent" : CLOSED[saved.state];
  const button = (shown: FooterButton) => {
    const held = open && shown.waits === true && reading.unanswered > 0;
    return (
      <Button key={shown.id} look={shown.look} held={held} hint={done || sending ? off : held ? "Answer the card’s questions first" : shown.hint} onPress={done || sending ? undefined : () => press(shown)}>
        {shown.label}
      </Button>
    );
  };
  const strip = useMemo(() => afterMergeStrip(card), [card]);
  const { title, body, inset } = useChartInset(card.risk !== undefined);
  const { more, scroller, content } = useMoreBelow();
  const openMenu = useCallback((src: string, at: Point) => setMenu({ src, at }), []);
  const reveal = useCallback(
    (frame: HTMLElement, { top, height }: { top: number; height: number }) => {
      const box = scroller.current;
      if (!box) return;
      const from = frame.getBoundingClientRect().top - box.getBoundingClientRect().top + top;
      const room = box.clientHeight - REVEAL_AIR;
      if (from < 0 || height > room) box.scrollBy({ top: from - REVEAL_AIR });
      else if (from + height > room) box.scrollBy({ top: from + height - room });
    },
    [scroller],
  );

  return (
    <article className={styles.card} data-response-card="" style={{ width }} aria-label={card.title}>
      <header className={styles.head}>
        <KindChip kind={cardKind(card)} size="large" />
        <span className={styles.meta} title={`${card.meta} · ${projectName}`}>
          {card.meta} · {projectName}
        </span>
        <Button size="small" look="ghost" onPress={agent.possible ? () => void openAgent() : undefined} hint={agent.possible ? "Show the terminal of the agent that wrote this card" : agent.reason}>
          Open agent
        </Button>
        <time className={styles.time} title={fullTime(saved.revisedAt)}>
          {shortTime(saved.revisedAt, now)}
        </time>
      </header>
      {!open && <Outcome saved={saved} delivery={delivery} now={now} />}
      {refusal !== undefined && (
        <p className={styles.refusal} role="alert">
          {refusal}
        </p>
      )}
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
              ref={bodyFrame}
              title={card.title}
              body={card.body}
              strip={strip}
              inset={inset}
              locked={!open}
              picks={open ? undefined : ((saved.state === "answered" ? saved.answered.answers : undefined) ?? NO_PICKS)}
              pictures={pictures}
              given={reading.answers}
              onAnswers={setReading}
              onReveal={reveal}
              onOpenLink={onOpenLink}
              onOpenPicture={onOpenPicture}
              onPictureMenu={openMenu}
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
          <Button size="small" onPress={onViewFile && (() => onViewFile(file))} hint={onViewFile ? undefined : "Crew keeps no copy of this file"}>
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
            readOnly={done || sending}
            maxLength={open ? WORDS_MAX : undefined}
            value={said ?? words}
            onChange={(event) => setWords(event.target.value)}
          />
        </div>
      )}
      <footer className={styles.actions}>
        {quiet.map(button)}
        <span className={styles.toAnswer} role="status">
          {open && reading.unanswered > 0 && own.some(({ waits }) => waits) && (reading.unanswered === 1 ? "1 question to answer" : `${reading.unanswered} questions to answer`)}
        </span>
        {own.map(button)}
      </footer>
      {menu && <Menu at={menu.at} label="Picture" items={[{ label: "Open in a new tab", run: () => onOpenPictureInTab(menu.src) }]} onClose={() => setMenu(undefined)} />}
    </article>
  );
}

/** What became of a card that waits no more, and when; then whether its agent has the answer. */
function Outcome({ saved, delivery, now }: { saved: Exclude<SavedCard, { state: "open" }>; delivery: CardDelivery | null; now: number }): ReactElement {
  return (
    <div className={styles.outcome}>
      {saved.state === "answered" ? (
        <OutcomeLine at={saved.answered.at} now={now}>
          You chose <strong>{saved.answered.button.label}</strong>
        </OutcomeLine>
      ) : (
        <OutcomeLine at={saved.withdrawn.at} now={now}>
          <strong>Withdrawn</strong> by the agent{saved.withdrawn.reason ? `: ${saved.withdrawn.reason}` : ""}
        </OutcomeLine>
      )}
      {saved.state === "answered" && delivery?.status === "delivered" && (
        <OutcomeLine at={delivery.at} now={now}>
          Delivered to the agent
        </OutcomeLine>
      )}
      {saved.state === "answered" && delivery?.status === "waiting" && <OutcomeLine now={now}>Not delivered yet. {delivery.reason}</OutcomeLine>}
    </div>
  );
}

function OutcomeLine({ at, now, children }: { at?: number; now: number; children: ReactNode }): ReactElement {
  return (
    <p>
      <span>{children}</span>
      {at !== undefined && (
        <time className={styles.time} title={fullTime(at)}>
          {shortTime(at, now)}
        </time>
      )}
    </p>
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
