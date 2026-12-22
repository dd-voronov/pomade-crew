// One card, whole. It takes the saved card and what each press does; it knows nothing of the tab around it.

import { type CardAnswer, type CardFile, mergeEffectOf, type SavedCard, settleEffectOf } from "pomade-kit/cards";
import { RISK_CHART_GAP, RiskChart, riskBodyInset, riskChartBox } from "pomade-kit/cards/react";
import { type ReactElement, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { shownKind } from "../../cards/shownKind";
import type { AgentReach, CardDelivery, CardFileLink, CardLanding, CardLeftOut, CardLine } from "../../cards/api";
import { Button } from "../core/Button";
import { KindChip } from "../core/Chip";
import { Menu } from "../core/Menu";
import { Segments } from "../core/Segments";
import { fullTime, shortTime } from "../core/time";
import { afterMergeStrip } from "./body/afterMerge";
import type { BodyReading } from "./body/bridge";
import type { CardPictures } from "./body/document";
import { hasControls, hasScript } from "./body/html";
import { CardBody, type CardBodyHandle, type Point } from "./CardBody";
import { cardLayout, wantedWidth } from "./cardLayout";
import styles from "./CardView.module.css";
import { type FooterButton, footerButtons } from "./footer";
import { LeftOut, versionOf } from "./LeftOut";
import { Linked } from "./Linked";
import { Thread } from "./Thread";

export const CARD_WIDTHS = [560, 800] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

/** What the user has given a card and not sent. */
export type CardDraft = {
  words: string;
  answers: CardAnswer[];
  /** The left out files that are to land, by `versionOf`; undefined while the user changed nothing of them. */
  putBack: readonly string[] | undefined;
};

export type GivenAnswer = { button: string; words: string; answers: CardAnswer[]; revision: number; putBack?: { path: string; hash: string }[] };

/** What a card in a popup has more: it fills the popup's height, and its head ends in the popup's own buttons. */
export type CardPopup = {
  /** In the head in place of the writer's name. */
  name: string;
  /** A press on that name shows the task; without it the name is plain. */
  onOpenTask?: (() => void) | undefined;
  /** Shows the agent's terminal beside the card. */
  onOpenTerminal: () => void;
  /** Why there is no terminal to show; the button is off then. */
  terminalOff?: string | undefined;
  tools: ReactNode;
  /** As wide as the popup is, whatever the card asks for. */
  fill: boolean;
};

/** How far down the body was scrolled; the view keeps it current, and starts there. */
export type CardPlace = { top: number };

/** Undefined once it is done, else why it is not, in a sentence for the user. */
type Refusal = string | undefined;

export type CardViewProps = {
  saved: SavedCard;
  projectName: string;
  now: number;
  /** The width the user chose; a card that asks for more is wider. */
  width?: CardWidth;
  /** What was said on the card, oldest first. */
  thread: readonly CardLine[];
  /** The bytes of the pictures kept beside the card's file. */
  pictures?: CardPictures;
  /** The names on the card that files were found for. */
  links?: readonly CardFileLink[];
  /** Where the answer is on its way to the agent; null when nothing was sent. */
  delivery: CardDelivery | null;
  /** What the press made of the card's task; null when it acts on none. */
  landing?: CardLanding | null;
  /** The copies of private files that are kept out of what the card merges. */
  leftOut?: readonly CardLeftOut[];
  /** The number of the open pull request the card's Discard closes. */
  pullRequest?: number | null;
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
  /** A press on a file's name: path number `at` of link number `link`. `apart`: with Cmd, in its project and not beside the card. */
  onOpenFile?: (file: { link: number; at: number; apart: boolean }) => Promise<Refusal>;
  /** The user did something in the body, whose events do not reach the page. */
  onActed?: () => void;
  place?: CardPlace | undefined;
  /** Set when the card stands in a popup and not alone on a page. */
  popup?: CardPopup | undefined;
};

const NO_PICKS: [] = [];
const NONE_LEFT_OUT: [] = [];
const NO_LINKS: [] = [];
/** The space between a name and the menu of its files, in pixels. */
const UNDER_NAME = 4;
const NOTHING_ASKED: BodyReading = { answers: [], unanswered: 0 };
const CLOSED = { answered: "This card is answered", withdrawn: "This card was withdrawn" };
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
  thread,
  pictures,
  links = NO_LINKS,
  delivery,
  landing = null,
  leftOut = NONE_LEFT_OUT,
  pullRequest = null,
  draft,
  onDraft,
  onAnswer,
  agent,
  onOpenAgent,
  onViewFile,
  onOpenPicture,
  onOpenPictureInTab,
  onOpenLink,
  onOpenFile,
  onActed,
  place,
  popup,
}: CardViewProps): ReactElement {
  const { card, revision } = saved;
  const open = saved.state === "open";
  const said = saved.state === "answered" ? saved.answered.words : undefined;
  const [words, setWords] = useState(draft?.words ?? "");
  const [reading, setReading] = useState<BodyReading>({ answers: draft?.answers ?? [], unanswered: 0 });
  const [putBack, setPutBack] = useState(draft?.putBack);
  /** Why the last press did nothing. */
  const [refusal, setRefusal] = useState<Refusal>();
  /** The revision whose button that drops work was pressed once: the next press of it is meant. */
  const [warned, setWarned] = useState<string>();
  const [sending, setSending] = useState(false);
  /** The revision whose answer was taken: its buttons stay off until the card's new state is here. */
  const [taken, setTaken] = useState<number>();
  const [menu, setMenu] = useState<{ src: string; at: Point }>();
  /** The name whose file is being chosen: its number, and where the menu stands. */
  const [choosing, setChoosing] = useState<{ link: number; at: Point }>();
  const pressed = useRef(false);
  const bodyFrame = useRef<CardBodyHandle>(null);
  const done = !open || taken === revision;
  const { room, layout } = useCardLayout(popup?.fill ? Infinity : wantedWidth(width, card.width), thread.length > 0);
  /** Which of the two the card shows where its thread has no column of its own. */
  const [showing, setShowing] = useState<"card" | "thread">("card");
  const [lines, setLines] = useState(thread.length);
  if (lines !== thread.length) {
    setLines(thread.length);
    // A line that comes while the card is on the screen is shown at once.
    if (thread.length > lines) setShowing("thread");
  }
  const threadInPlace = layout.home === "in-place" && showing === "thread";

  useEffect(() => {
    onDraft?.(done ? undefined : { words, answers: reading.answers, putBack });
  }, [onDraft, done, words, reading, putBack]);

  const merges = card.actions.some((action) => mergeEffectOf(action) !== undefined);
  /** What the user chose while the card waits, then what was sent. */
  const files = open && putBack ? leftOut.map((file) => ({ ...file, back: putBack.includes(versionOf(file)) })) : leftOut;
  const turn = (file: CardLeftOut): void => setPutBack(files.filter((each) => each.back !== (each === file)).map(versionOf));

  const answerWith = async ({ id, label, waits }: FooterButton): Promise<void> => {
    const action = card.actions.find((each) => each.id === id);
    const drops = action !== undefined && settleEffectOf(action) !== undefined;
    if (drops && warned !== `${revision}/${id}`) {
      setWarned(`${revision}/${id}`);
      const what = pullRequest === null ? "deletes the branch and its worktree" : `closes pull request #${pullRequest} without merging and deletes the branch, here and on GitHub, and its worktree`;
      return setRefusal(`${label} ${what}, with every commit that is not on main. Press ${label} again to do it.`);
    }
    setWarned(undefined);
    setRefusal(undefined);
    const read = hasControls(card.body) ? await bodyFrame.current?.read() : NOTHING_ASKED;
    if (!read) return setRefusal("The card’s questions could not be read, so nothing was sent. Press again.");
    if (waits && read.unanswered > 0) {
      // A body behind the thread takes no keyboard: it comes forward first.
      flushSync(() => setShowing("card"));
      return bodyFrame.current?.showUnanswered();
    }
    if (new TextEncoder().encode(JSON.stringify(read.answers)).byteLength > ANSWERS_MAX_BYTES) return setRefusal("These answers are too long to send. Shorten them and press again.");
    setSending(true);
    const refused = await onAnswer({ button: id, words: words.trim(), answers: read.answers, revision, ...(action && mergeEffectOf(action) ? { putBack: files.flatMap(({ path, hash, back }) => (back ? [{ path, hash }] : [])) } : {}) });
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
  const charted = card.risk !== undefined && !threadInPlace;
  const strip = useMemo(() => afterMergeStrip(card), [card]);
  const { title, body, inset } = useChartInset(card.risk !== undefined);
  const { more, scroller, content } = useMoreBelow(place);
  const openFile = async (link: number, at: number, apart: boolean) => {
    setRefusal(undefined);
    setRefusal(await onOpenFile?.({ link, at, apart }));
  };
  /** The body's frame says which name was pressed, and nothing holds it to those there are. */
  const pressFile = (link: number, at: Point, apart: boolean) => {
    const paths = links[link]?.paths ?? [];
    if (paths.length > 1) setChoosing({ link, at: { x: at.x, y: at.y + UNDER_NAME } });
    else if (paths.length === 1) void openFile(link, 0, apart);
  };
  const choices = choosing === undefined ? [] : (links[choosing.link]?.paths ?? []);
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
    <div ref={room} className={styles.room}>
      <article className={styles.card} data-response-card="" data-popup={popup ? "" : undefined} style={{ width: layout.card + layout.thread }} aria-label={card.title}>
        <div className={styles.main}>
          <header className={styles.head}>
            <KindChip kind={shownKind(card)} size={popup ? "medium" : "large"} />
            {popup ? (
              <>
                {popup.onOpenTask ? (
                  <button type="button" className={`${styles.meta} ${styles.task}`} title="Open the task" onClick={popup.onOpenTask}>
                    {popup.name} · {projectName}
                  </button>
                ) : (
                  <span className={styles.meta}>
                    {popup.name} · {projectName}
                  </span>
                )}
                <Button size="small" onPress={popup.terminalOff === undefined ? popup.onOpenTerminal : undefined} hint={popup.terminalOff}>
                  Open terminal
                </Button>
                {popup.tools}
              </>
            ) : (
              <>
                <span className={styles.meta} title={`${card.meta} · ${projectName}`}>
                  {card.meta} · {projectName}
                </span>
                <Button size="small" look="ghost" onPress={agent.possible ? () => void openAgent() : undefined} hint={agent.possible ? "Show the terminal of the agent that wrote this card" : agent.reason}>
                  Open agent
                </Button>
                <time className={styles.time} title={fullTime(saved.revisedAt)}>
                  {shortTime(saved.revisedAt, now)}
                </time>
              </>
            )}
          </header>
          {!open && <Outcome saved={saved} delivery={delivery} landing={landing} now={now} />}
          {refusal !== undefined && (
            <p className={styles.refusal} role="alert">
              {refusal}
            </p>
          )}
          {layout.home === "in-place" && (
            <div className={styles.segments}>
              <Segments
                label="Card or thread"
                segments={[
                  { id: "card", label: "Card" },
                  { id: "thread", label: `Thread · ${thread.length}` },
                ]}
                shown={showing}
                onShow={setShowing}
              />
            </div>
          )}
          <div ref={title} className={styles.titleRow} style={charted ? { paddingRight: 20 + riskChartBox().width + RISK_CHART_GAP } : undefined}>
            <h1 className={styles.title}>
              <Linked text={card.title} links={links} onOpenFile={pressFile} />
            </h1>
            {card.risk && !threadInPlace && (
              <div className={styles.chart}>
                <RiskChart risk={card.risk} />
              </div>
            )}
          </div>
          {threadInPlace && (
            <div className={styles.threadInPlace}>
              <Thread lines={thread} now={now} links={links} onOpenFile={pressFile} />
            </div>
          )}
          <div ref={body} className={styles.bodyArea} data-behind={threadInPlace || undefined}>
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
                  links={links}
                  given={reading.answers}
                  onAnswers={setReading}
                  onReveal={reveal}
                  onOpenLink={onOpenLink}
                  onOpenFile={pressFile}
                  onOpenPicture={onOpenPicture}
                  onPictureMenu={openMenu}
                  onActed={onActed}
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
          {files.length > 0 && <LeftOut files={files} landed={landing?.status === "done"} onTurn={open && merges ? (done || sending ? "off" : turn) : undefined} />}
          {(said !== undefined || open) && (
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
        </div>
        {layout.home === "beside" && (
          <aside className={styles.thread} style={{ width: layout.thread }}>
            <h2>Thread</h2>
            <Thread lines={thread} now={now} links={links} onOpenFile={pressFile} />
          </aside>
        )}
        {menu && <Menu at={menu.at} label="Picture" items={[{ label: "Open in a new tab", run: () => onOpenPictureInTab(menu.src) }]} onClose={() => setMenu(undefined)} />}
        {choosing && choices.length > 0 && (
          <Menu
            at={choosing.at}
            label={links[choosing.link]?.name ?? ""}
            items={choices.map((path, at) => {
              const cut = path.lastIndexOf("/");
              return { label: path.slice(cut + 1), note: cut < 0 ? "The workspace’s folder" : path.slice(0, cut), run: (apart) => void openFile(choosing.link, at, apart) };
            })}
            onClose={() => setChoosing(undefined)}
          />
        )}
      </article>
    </div>
  );
}

const RUNNING = { merge: "Merging into main", discard: "Discarding the branch and its worktree", close: "Closing the task" };
const RUNNING_PULL = { ...RUNNING, merge: "Merging the pull request", discard: "Closing the pull request and discarding the branch and its worktree" };
const WAITING = { merge: "Not merged yet.", discard: "Not discarded yet.", close: "The task is not closed yet." };

function landedWords(landing: Extract<CardLanding, { status: "done" }>): string {
  const { pullRequest } = landing;
  if (landing.kind === "discard") {
    if (pullRequest === undefined) return "Discarded the branch and its worktree";
    return landing.open ? `Discarded the branch and its worktree. Pull request #${pullRequest} is still open: close it on GitHub` : `Closed pull request #${pullRequest} and discarded the branch and its worktree`;
  }
  if (landing.kind === "close") {
    const left = pullRequest === undefined ? "" : `. Pull request #${pullRequest} stays open for its maintainer`;
    return landing.branch === undefined ? `Closed the task${left}` : `Closed the task${left}. The branch ${landing.branch} stays: it has work that is not on ${pullRequest === undefined ? "main" : "GitHub"}`;
  }
  if (pullRequest !== undefined) return `Merged on GitHub${landing.commit === null ? "" : ` as ${landing.commit.slice(0, 7)}`}`;
  return landing.commit === null ? "Nothing was left to merge into main" : `Merged into main as ${landing.commit.slice(0, 7)}`;
}

/** What became of a card that waits no more, and when; then what the press did, or whether its agent has the answer. */
function Outcome({ saved, delivery, landing, now }: { landing: CardLanding | null; saved: Exclude<SavedCard, { state: "open" }>; delivery: CardDelivery | null; now: number }): ReactElement {
  return (
    <div className={styles.outcome}>
      {saved.state === "answered" ? (
        <OutcomeLine at={saved.answered.at} now={now}>
          You chose <strong>{saved.answered.button.label}</strong>
        </OutcomeLine>
      ) : (
        <OutcomeLine at={saved.withdrawn.at} now={now}>
          <strong>Withdrawn</strong>{saved.withdrawn.reason ? `: ${saved.withdrawn.reason}` : ""}
        </OutcomeLine>
      )}
      {saved.state === "answered" && delivery?.status === "delivered" && (
        <OutcomeLine at={delivery.at} now={now}>
          Delivered to the agent
        </OutcomeLine>
      )}
      {saved.state === "answered" && delivery?.status === "waiting" && <OutcomeLine now={now}>Not delivered yet. {delivery.reason}</OutcomeLine>}
      {landing?.status === "running" && <OutcomeLine now={now}>{(landing.pullRequest === undefined ? RUNNING : RUNNING_PULL)[landing.kind]}</OutcomeLine>}
      {landing?.status === "waiting" && (
        <OutcomeLine now={now}>
          {WAITING[landing.kind]} {landing.reason}
        </OutcomeLine>
      )}
      {landing?.status === "done" && (
        <OutcomeLine at={landing.at} now={now}>
          {landedWords(landing)}
        </OutcomeLine>
      )}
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

/** The card's columns in the room it has on the screen, which `room` measures. */
function useCardLayout(wanted: number, hasThread: boolean) {
  const room = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(Infinity);
  useLayoutEffect(() => {
    const box = room.current;
    if (!box) return;
    // A tab behind another has no width.
    const measure = () => box.clientWidth > 0 && setWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return { room, layout: cardLayout(width, wanted, hasThread) };
}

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

/** Whether the body goes on below what is seen: then its last lines fade out. The body starts at `place` and keeps it. */
function useMoreBelow(place: CardPlace | undefined) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const box = scroller.current;
    if (!box || !content.current) return;
    // The body is as tall as its frame says, some time after it is drawn: until then there is nowhere to scroll to.
    let wanted = place?.top ?? 0;
    const settle = () => (wanted = 0);
    const look = () => {
      if (wanted > 0 && box.scrollHeight - box.clientHeight >= wanted) {
        box.scrollTop = wanted;
        settle();
      }
      if (place && wanted === 0 && box.clientHeight > 0) place.top = box.scrollTop;
      setMore(box.scrollHeight - box.scrollTop - box.clientHeight > 1);
    };
    const observer = new ResizeObserver(look);
    observer.observe(box);
    observer.observe(content.current);
    box.addEventListener("scroll", look, { passive: true });
    // The reader goes elsewhere first.
    box.addEventListener("wheel", settle, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener("wheel", settle);
      box.removeEventListener("scroll", look);
    };
  }, [place]);
  return { more, scroller, content };
}
