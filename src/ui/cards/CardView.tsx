// One card, whole. It takes the saved card and what each press does; it knows nothing of the tab around it.

import { type CardAnswer, type CardFile, mergeEffectOf, NOTE_DONE_ACTION_ID, type SavedCard, settleEffectOf } from "pomade-kit/cards";
import { RISK_CHART_GAP, RiskChart, riskBodyInset, riskChartBox } from "pomade-kit/cards/react";
import { type CSSProperties, type ReactElement, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { CardNote } from "../../cards/notes";
import { shownKind } from "../../cards/shownKind";
import type { SessionFile } from "../../engine/sessionApi";
import type { AgentReach, CardDelivery, CardFileLink, CardLanding, CardLeftOut, CardLine, OwnCard } from "../../cards/api";
import { Button, IconButton } from "../core/Button";
import { KindChip } from "../core/Chip";
import { PointerIcon, SessionIcon, WarningIcon } from "../core/icons";
import { Menu } from "../core/Menu";
import { fullTime, shortTime } from "../core/time";
import { type Chosen, choose, letGo } from "../session/chosenFiles";
import { useDrop } from "../session/SessionFoot";
import { withAnswer } from "./answerLine";
import { Asked } from "./Asked";
import { writtenBy } from "./askedWords";
import { afterMergeStrip } from "./body/afterMerge";
import type { BodyReading } from "./body/bridge";
import type { CardPictures } from "./body/document";
import { hasControls, hasScript } from "./body/html";
import { CardBody, type CardBodyHandle, type Point } from "./CardBody";
import { CardFoot, Cue } from "./CardFoot";
import { CONVERSATION_WIDTH, wantedWidth } from "./cardLayout";
import styles from "./CardView.module.css";
import { Conversation } from "./Conversation";
import { FindInCard, SEEK } from "./FindInCard";
import { type FooterButton, footerButtons } from "./footer";
import { LeftOut, versionOf } from "./LeftOut";
import { Linked } from "./Linked";
import { withMarks } from "./news";
import { NewsStrip } from "./NewsStrip";
import { NoteBox } from "./notes/NoteBox";
import type { CardDraft } from "./notes/unsent";
import { sentNote, useNotes } from "./notes/useNotes";
import { Outcome } from "./Outcome";
import { QuestionCount } from "./QuestionCount";
import { questionsOf } from "./picksWords";
import { keyOf, useCardKeys } from "./useCardKeys";
import { useFindKey } from "./useFindKey";

export const CARD_WIDTHS = [560, 800] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

/** `answers`: how the card's questions stand, once one of them was answered. */
export type GivenComment = { words: string; notes: CardNote[]; files: SessionFile[]; revision: number; answers?: CardAnswer[] };
export type GivenAnswer = GivenComment & { button: string; answers: CardAnswer[]; putBack?: { path: string; hash: string }[] };

/** What a card in a popup has more: it fills the popup's height, and its head ends in the popup's own buttons. */
export type CardPopup = {
  /** In the head in place of the writer's name. */
  name: string;
  /** A press on that name shows the task; without it the name is plain. */
  onOpenTask?: (() => void) | undefined;
  /** Shows the agent's terminal beside the card. */
  onOpenTerminal: () => void;
  /** Why there is no terminal to show: the button is off and says it. */
  terminalOff?: string | undefined;
  /** The user made the conversation show, which takes room beside the card's text. */
  onConversation?: (() => void) | undefined;
  tools: ReactNode;
  /** As wide as the popup is, whatever the card asks for. */
  fill: boolean;
};

/**
 * How far down the body was scrolled, whether the conversation was hidden, and the files that wait to be sent; the view
 * keeps it current, and starts there.
 */
export type CardPlace = { top: number; folded?: boolean; files?: readonly Chosen[] };

/** Undefined once it is done, else why it is not, in a sentence for the user. */
type Refusal = string | undefined;

/** What a press became that is neither the card's plain answer nor refused. */
export type Pressed = {
  /** The card waits on, and its buttons take the next press. */
  stays: boolean;
  /** For the user, on the card. */
  words?: string;
  /** The words and comments that were given with it are in the conversation now. */
  sent?: boolean;
  /** Another agent reads the plan now, which a line in the body says. */
  critique?: boolean;
};

/** A web page the card points at. */
export type CardPageRow = {
  /** The page, and how it is now. */
  line: string;
  /** Its button; without one, the card's own buttons open the page. */
  button?: { label: string; onPress: () => Promise<Refusal> };
};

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
  /** Where what was sent last is on its way to the agent; null when nothing was. */
  delivery: CardDelivery | null;
  /** What the press made of the card's task; null when it acts on none. */
  landing?: CardLanding | null;
  /** The copies of private files that are kept out of what the card merges. */
  leftOut?: readonly CardLeftOut[];
  /** Puts one of them back, or leaves it out again, at once; without it that is a choice that goes with Merge. */
  onTurnFile?: ((file: CardLeftOut) => Promise<Refusal>) | undefined;
  /** The number of the open pull request the card's Discard closes. */
  pullRequest?: number | null;
  /** What a card of the crew's own sessions has more. */
  own?: OwnCard | undefined;
  page?: CardPageRow | undefined;
  /** Sends the session on that has not read the answer. */
  onContinue?: () => Promise<Refusal>;
  /** What was given before, when the card was last on the screen. */
  draft?: CardDraft | undefined;
  /** After each change; undefined once there is nothing left to send. */
  onDraft?: (draft: CardDraft | undefined) => void;
  /** A button of an open card. The buttons take no other press until the card has changed. */
  onAnswer: (answer: GivenAnswer) => Promise<Refusal | Pressed>;
  /** Words under an open card and notes on its parts, which press no button. */
  onComment: (comment: GivenComment) => Promise<Refusal>;
  /** Hands files over that go with the next answer or comment; rejects when one was not taken. Without it none can be added. */
  onHandOver?: ((files: readonly Chosen[]) => Promise<SessionFile[]>) | undefined;
  /** A press on a file that went with a line of the conversation, by the line's number and its place there. */
  onOpenSent: (line: number, at: number) => Promise<Refusal>;
  agent: AgentReach;
  /** That agent is in the middle of a turn. */
  agentWorks: boolean;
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
const NEXT_VERSION = "The next version of this card has the files as you chose. Merge that one";
const NONE_LEFT_OUT: [] = [];
const NO_LINKS: [] = [];
/** The space between a name and the menu of its files, in pixels. */
const UNDER_NAME = 4;
const NO_NOTES: [] = [];
const NO_MARKS: [] = [];
const NO_FILES: readonly Chosen[] = [];
const FILES_NOT_SENT = "The files could not be read or handed over, so nothing was sent. Press again.";
/** The one button of a card on which nothing waits any more. */
const CLOSE: FooterButton = { id: NOTE_DONE_ACTION_ID, label: "Close", look: "primary", hint: "Take it off the list" };
/** By the user: a text that the card brings along is none, nor is a default. */
const isPicked = ({ changed, skipped, labels = [] }: CardAnswer): boolean => changed || (skipped !== true && labels.some((label) => label !== ""));
const NOTHING_ASKED: BodyReading = { answers: [], unanswered: 0, counts: { all: 0, picked: 0, defaults: 0 } };
const CLOSED = { answered: "This card is answered", withdrawn: "This card was withdrawn" };
/** The most a card's answers may weigh: Infinitary's. */
const ANSWERS_MAX_BYTES = 64 * 1024;

/** Half the width of the chart's rings, which stand in the middle of its box; the rest is room for the names of its axes. */
const RINGS = 40;
/** What a title keeps clear of the chart: all of its box, and in a narrow card its rings alone. */
const CHART_ROOM = { "--chart": `${riskChartBox().width + RISK_CHART_GAP}px`, "--rings": `${riskChartBox().width / 2 + RINGS + RISK_CHART_GAP}px` } as CSSProperties;
/** The empty band under the chart's lowest dot, which the kit's own inset also lets the body use. */
const CHART_FOOT = 8;
/** The space over the body's first line, which an outline of a part takes (`body/style.ts`). */
const BODY_AIR = 4;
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
  onTurnFile,
  pullRequest = null,
  own,
  page,
  onContinue,
  draft,
  onDraft,
  onAnswer,
  onComment,
  onHandOver,
  onOpenSent,
  agent,
  agentWorks,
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
  const isMates = saved.owner.kind === "group";
  const open = saved.state === "open";
  const news = own?.news ?? undefined;
  const isEnded = news?.is === "ended";
  const byCrew = own?.byCrew === true;
  const newParts = own?.marks ?? NO_MARKS;
  const bodyText = useMemo(() => withMarks(card.body, newParts), [card.body, newParts]);
  const [words, setWords] = useState(draft?.words ?? "");
  const [reading, setReading] = useState<BodyReading>({ ...NOTHING_ASKED, answers: draft?.answers ?? [] });
  const [putBack, setPutBack] = useState(draft?.putBack);
  const [folded, setFolded] = useState(place?.folded ?? false);
  const notes = useNotes(draft?.notes ?? NO_NOTES, !folded, onActed);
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
  const [chosen, setChosen] = useState(place?.files ?? NO_FILES);
  const keepChosen = (files: readonly Chosen[]) => {
    if (place) place.files = files;
    setChosen(files);
  };
  /** Why a file did not go in. */
  const [fileRefusal, setFileRefusal] = useState("");
  /** The words that are looked for in the card; undefined while nothing is. */
  const [sought, setSought] = useState<string>();
  const [found, setFound] = useState({ words: "", count: 0 });
  const onFound = useCallback((words: string, count: number) => setFound({ words, count }), []);
  const pressed = useRef(false);
  const bodyFrame = useRef<CardBodyHandle>(null);
  const done = !open || taken === revision;
  const field = useRef<HTMLTextAreaElement>(null);
  const lines = useMemo(() => withAnswer(thread, saved, own), [thread, saved, own]);
  const waiting = open ? notes.notes.length : 0;
  const hasTalk = lines.length > 0 || waiting > 0;
  /** The conversation is a column of the card, and the card's foot is at its end. */
  const talk = hasTalk && (!folded || sought !== undefined);
  const fold = (hide: boolean) => {
    if (place) place.folded = hide;
    setFolded(hide);
    if (!hide) popup?.onConversation?.();
  };
  // A comment shows its column when it is made, also when what was typed becomes one by the next click on the card.
  const known = useRef(waiting);
  useLayoutEffect(() => {
    if (waiting > known.current) fold(false);
    known.current = waiting;
  });

  useEffect(() => {
    onDraft?.(done ? undefined : { words, answers: reading.answers, putBack, notes: notes.all });
  }, [onDraft, done, words, reading, putBack, notes.all]);

  // Esc is done with the search, where the keyboard is in it, then with the box, then the field of a comment, then the mode, and only then what the card stands in.
  const { commenting, comment, box, close, editing, leave } = notes;
  const isNoting = commenting || box !== undefined || editing !== undefined;
  const isFinding = sought !== undefined;
  useEffect(() => {
    if (!isNoting && !isFinding) return;
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      // Under a popup that covers the card, Esc is that popup's.
      if (!scroller.current?.checkVisibility({ visibilityProperty: true })) return;
      event.preventDefault();
      if (isFinding && (!isNoting || (event.target instanceof Element && event.target.closest("[data-find]")))) closeFind();
      else if (box) close(true);
      else if (editing) leave();
      else comment(false);
    };
    window.addEventListener("keydown", press, true);
    return () => window.removeEventListener("keydown", press, true);
  });
  const hasSelection = box?.of === "words";
  useEffect(() => {
    const body = bodyFrame.current;
    return hasSelection ? () => body?.deselect() : undefined;
  }, [hasSelection]);

  const merges = card.actions.some((action) => mergeEffectOf(action) !== undefined);
  /** What the user chose while the card waits, then what was sent. */
  const files = open && putBack && !onTurnFile ? leftOut.map((file) => ({ ...file, back: putBack.includes(versionOf(file)) })) : leftOut;
  const turn = (file: CardLeftOut): void => {
    if (!onTurnFile) return setPutBack(files.filter((each) => each.back !== (each === file)).map(versionOf));
    once(async () => {
      setRefusal(undefined);
      setSending(true);
      const refused = await onTurnFile(file);
      setSending(false);
      setRefusal(refused);
    });
  };

  const answerWith = async ({ id, label, waits }: FooterButton): Promise<void> => {
    const action = card.actions.find((each) => each.id === id);
    const drops = action !== undefined && settleEffectOf(action) !== undefined;
    if (drops && warned !== `${revision}/${id}`) {
      setWarned(`${revision}/${id}`);
      if (own) return setRefusal(`${label} closes the task and ends its session. Nothing of its work gets on main. The work is kept: you find it under Group, at the top of the Group Leader’s screen. Press ${label} again to do it.`);
      const what = pullRequest === null ? "deletes the branch and its worktree" : `closes pull request #${pullRequest} without merging and deletes the branch, here and on GitHub, and its worktree`;
      return setRefusal(`${label} ${what}, with every commit that is not on main. Press ${label} again to do it.`);
    }
    setWarned(undefined);
    setRefusal(undefined);
    const read = hasControls(card.body) && !isEnded ? await bodyFrame.current?.read() : NOTHING_ASKED;
    if (!read) return setRefusal("The card’s questions could not be read, so nothing was sent. Press again.");
    if (waits && read.unanswered > 0) {
      return bodyFrame.current?.showUnanswered();
    }
    if (new TextEncoder().encode(JSON.stringify(read.answers)).byteLength > ANSWERS_MAX_BYTES) return setRefusal("These answers are too long to send. Shorten them and press again.");
    setSending(true);
    const handed = await handOver();
    if (!handed) return;
    const said = await onAnswer({ button: id, words: words.trim(), notes: notes.all.map(sentNote), files: handed, answers: read.answers, revision, ...(action && mergeEffectOf(action) && !onTurnFile ? { putBack: files.flatMap(({ path, hash, back }) => (back ? [{ path, hash }] : [])) } : {}) });
    setSending(false);
    const { stays, words: told, sent, critique }: Pressed = typeof said === "string" ? { stays: true, words: said } : (said ?? { stays: false });
    if (sent || !stays) forgetFiles();
    if (sent) forgetWords();
    if (critique) bodyFrame.current?.showCritique();
    if (!stays) setTaken(revision);
    setRefusal(told);
  };
  const forgetWords = (): void => {
    setWords("");
    notes.clear();
  };
  const forgetFiles = (): void => {
    chosen.forEach(letGo);
    keepChosen(NO_FILES);
    setFileRefusal("");
  };
  /** Undefined when they were not taken, which the user is told. */
  const handOver = async (): Promise<SessionFile[] | undefined> => {
    if (chosen.length === 0) return [];
    try {
      return await onHandOver?.(chosen);
    } catch (error) {
      console.error("Crew: a file was not handed over", error);
      setSending(false);
      setRefusal(FILES_NOT_SENT);
      return undefined;
    }
  };
  const sendComment = async (): Promise<void> => {
    const { all } = notes;
    if (words.trim() === "" && all.length === 0 && chosen.length === 0) return field.current?.focus();
    setRefusal(undefined);
    setSending(true);
    // As they stand this moment; a body that does not say them holds back no words.
    const read = own && reading.answers.some(isPicked) ? await bodyFrame.current?.read() : undefined;
    const handed = await handOver();
    if (!handed) return;
    const refused = await onComment({ words: words.trim(), notes: all.map(sentNote), files: handed, revision, ...(read ? { answers: read.answers } : {}) });
    setSending(false);
    if (refused !== undefined) return setRefusal(refused);
    forgetFiles();
    forgetWords();
    fold(false);
  };
  const once = (act: () => Promise<void>) => {
    if (pressed.current) return;
    pressed.current = true;
    void act().finally(() => (pressed.current = false));
  };
  const press = (button: FooterButton) => once(() => answerWith(button));
  const send = () => once(sendComment);
  const goOn = () =>
    once(async () => {
      setRefusal(undefined);
      setRefusal(await onContinue?.());
    });
  const openPage = () =>
    once(async () => {
      setRefusal(undefined);
      setRefusal(await page?.button?.onPress());
    });
  const openAgent = async () => {
    setRefusal(undefined);
    setRefusal(await onOpenAgent());
  };

  const takesFiles = open && onHandOver !== undefined && !done && !sending;
  const held = useRef(chosen);
  held.current = chosen;
  const addFiles = (files: File[]): void => {
    if (!takesFiles) return;
    setFileRefusal("");
    void choose(held.current, files).then(({ taken, refusal: why = "" }) => {
      keepChosen([...held.current, ...taken]);
      setFileRefusal(why);
      field.current?.focus({ preventScroll: true });
    });
  };
  const drop = useDrop(takesFiles ? addFiles : undefined);

  const off = open ? "Your answer is being sent" : CLOSED[saved.state];
  const shownButtons = !open ? [] : isEnded ? [CLOSE] : footerButtons(card);
  const buttons = shownButtons.map((shown, at) => {
    const held = shown.waits === true && reading.unanswered > 0;
    const action = card.actions.find((each) => each.id === shown.id);
    /** A merge of this version would not do what the user chose about its private files. */
    const isLate = files.some((file) => file.waits) && action !== undefined && mergeEffectOf(action) !== undefined;
    // With comments that wait, sending them is what the user most likely wants.
    const look = waiting > 0 && shown.look === "primary" ? "plain" : shown.look;
    const onPress = done || sending || isLate ? undefined : () => press(shown);
    const does = held ? "Answer the card’s questions first" : (own?.hints?.[shown.id] ?? shown.hint ?? shown.label);
    const key = keyOf(at, shownButtons.length);
    const button = (
      <Button look={look} held={held} shortcut={key} hint={done || sending ? off : isLate ? NEXT_VERSION : key === undefined ? does : `${does} (⌘${key})`} onPress={onPress}>
        {shown.label}
      </Button>
    );
    return { id: shown.id, wayOut: shown.wayOut === true, button, onPress };
  });
  const article = useRef<HTMLElement>(null);
  useCardKeys(
    article,
    buttons.map(({ onPress }) => onPress),
  );
  /** What had the keyboard before the search. */
  const before = useRef<Element | null>(null);
  const find = () => {
    if (isFinding) return article.current?.querySelector<HTMLInputElement>("[data-find] input")?.select();
    before.current = document.activeElement;
    setSought("");
  };
  const closeFind = () => {
    setSought(undefined);
    setFound({ words: "", count: 0 });
    const back = before.current instanceof HTMLElement && before.current !== document.body && article.current?.contains(before.current) ? before.current : scroller.current;
    back?.focus({ preventScroll: true });
  };
  useFindKey(article, find);
  const questions = useMemo(() => questionsOf(card.body), [card.body]);
  const openSent = async (line: number, at: number) => {
    setRefusal(undefined);
    setRefusal(await onOpenSent(line, at));
  };
  const footNote = isEnded && words.trim() !== "" ? "Your message goes with Close" : "";
  const toAnswer = shownButtons.some(({ waits }) => waits) ? reading.unanswered : 0;
  const count = !isEnded && reading.counts.all > 0 && <QuestionCount counts={reading.counts} toAnswer={toAnswer} onStep={(to) => bodyFrame.current?.step(to)} />;
  const cue = hasTalk && !talk && <Cue last={lines.at(-1)} unsent={open ? notes.notes : NO_NOTES} isMates={isMates} onShow={() => fold(false)} />;
  const undelivered = open && delivery?.status === "waiting" && delivery.why !== "sending" ? `Not delivered yet. ${delivery.reason}` : undefined;
  const isAtWork = open && agentWorks && delivery?.status === "delivered" && lines.at(-1)?.who === "captain";
  /** The project beside the name; a card about every group has none. */
  const inPlace = own?.everyGroup ? "" : ` · ${projectName}`;
  const name = byCrew ? card.meta : (popup?.name ?? card.meta);
  /** A session of Crew's own, by its button in the head. */
  const openSession = (press: () => void) => (
    <span className={styles.collapses}>
      <Button size="small" name="Open session" hint="Show the session beside the card" onPress={press}>
        <span className={styles.sign}>
          <SessionIcon />
        </span>
        <span className={styles.words}>Open session</span>
      </Button>
    </span>
  );
  const writer = writtenBy(card);
  const charted = card.risk !== undefined;
  const strip = useMemo(() => afterMergeStrip(card), [card]);
  const { title, body, inset } = useChartInset(charted);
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
    <div className={styles.room}>
      <article ref={article} className={styles.card} data-response-card="" data-popup={popup ? "" : undefined} data-own={own ? "" : undefined} data-talk={talk || undefined} data-over={drop.over || undefined} {...drop.on} style={{ width: popup?.fill ? "100%" : wantedWidth(width, card.width) + (talk ? CONVERSATION_WIDTH : 0) }} aria-label={withoutCodeMarks(card.title)}>
        <header className={styles.head}>
          {byCrew ? (
            <span className={styles.app} title="From Crew itself">
              <WarningIcon />
            </span>
          ) : (
            <KindChip kind={isEnded ? "decision" : shownKind(card)} size={popup ? "medium" : "large"} />
          )}
          {isFinding ? (
            <FindInCard card={article} body={bodyFrame} text={scroller} words={sought} onWords={setSought} found={found} version={`${revision}/${lines.length}/${talk}/${landing?.status}`} onClose={closeFind} />
          ) : (
            <>
              <span className={styles.meta} title={popup ? undefined : `${card.meta} · ${projectName}`}>
                {popup?.onOpenTask ? (
                  <button type="button" title="Open the task" data-drags="" onClick={popup.onOpenTask}>
                    {name}
                    {inPlace}
                  </button>
                ) : (
                  <span>
                    {name}
                    {inPlace}
                  </span>
                )}
              </span>
              {writer && (
                <span className={styles.model} title={writer.hint}>
                  {writer.name}
                  {writer.effort !== "" && <span className={styles.words}> · {writer.effort}</span>}
                </span>
              )}
              {!done && !isEnded && !byCrew && (
                <span className={styles.collapses}>
                  <Button
                    size="small"
                    name="Comment"
                    pressed={commenting}
                    hint={notes.isFull ? "Send these comments first" : commenting ? "Stop commenting" : "Comment on parts of this card"}
                    onPress={sending || (notes.isFull && !commenting) ? undefined : () => comment(!commenting)}
                  >
                    <PointerIcon />
                    <span className={styles.words}>Comment</span>
                  </Button>
                </span>
              )}
              {popup ? (
                <>
                  {!own && (
                    <Button size="small" onPress={popup.terminalOff === undefined ? popup.onOpenTerminal : undefined} hint={popup.terminalOff}>
                      Open terminal
                    </Button>
                  )}
                  {own?.lane && openSession(popup.onOpenTerminal)}
                </>
              ) : (
                <>
                  {!own && (
                    <Button size="small" look="ghost" onPress={agent.possible ? () => void openAgent() : undefined} hint={agent.possible ? "Show the terminal of the agent that wrote this card" : agent.reason}>
                      Open agent
                    </Button>
                  )}
                  {own?.lane && openSession(() => void openAgent())}
                  <time className={styles.time} title={fullTime(saved.revisedAt)}>
                    {shortTime(saved.revisedAt, now)}
                  </time>
                </>
              )}
            </>
          )}
          {popup?.tools}
        </header>
        {refusal !== undefined && (
          <p className={styles.refusal} role="alert">
            {refusal}
          </p>
        )}
        {news && <NewsStrip news={news} now={now} hint={`Sends ${saved.owner.kind === "group" ? "the Group Leader" : (card.meta.split(" ")[0] ?? "the crewmate")} on with your answer`} onContinue={goOn} />}
        <div className={styles.columns}>
          <div className={styles.grid} data-talk={talk || undefined}>
            <div className={styles.main}>
              <div ref={title} {...SEEK} className={styles.titleRow} data-charted={charted || undefined} style={charted ? CHART_ROOM : undefined}>
                <h1 className={styles.title}>
                  <Linked text={card.title} links={links} onOpenFile={pressFile} />
                </h1>
                {card.asked && <Asked asked={card.asked} now={now} sought={sought ?? ""} />}
                {card.risk && (
                  <div className={styles.chart}>
                    <RiskChart risk={card.risk} />
                  </div>
                )}
              </div>
              <div ref={body} className={styles.bodyArea}>
                <div ref={scroller} className={styles.body} data-bars={newParts.length > 0 || undefined} data-card-body="" tabIndex={0} role="region" aria-label="Card">
                  <div ref={content}>
                    <CardBody
                      ref={bodyFrame}
                      title={withoutCodeMarks(card.title)}
                      body={bodyText}
                      strip={strip}
                      inset={inset}
                      locked={!open || isEnded}
                      picks={open ? undefined : ((saved.state === "answered" ? saved.answered.answers : undefined) ?? NO_PICKS)}
                      pictures={pictures}
                      links={links}
                      given={reading.answers}
                      onAnswers={setReading}
                      onReveal={reveal}
                      onFound={onFound}
                      onOpenLink={onOpenLink}
                      onOpenFile={pressFile}
                      onOpenPicture={onOpenPicture}
                      onPictureMenu={openMenu}
                      onActed={onActed}
                      marks={notes.marks}
                      pointing={commenting}
                      onPage={notes.onPage}
                    />
                    {hasScript(card.body) && <p className={styles.still}>This card has drawings that move by a script. Crew shows them still.</p>}
                  </div>
                </div>
                <div className={styles.fade} data-more={more || undefined} />
              </div>
              {page && (
                <div className={`${styles.file} ${styles.page}`}>
                  <span className={styles.fileTag}>PAGE</span>
                  <span className={styles.pageLine} title={page.line}>
                    {page.line}
                  </span>
                  {page.button && (
                    <Button size="small" onPress={openPage}>
                      {page.button.label}
                    </Button>
                  )}
                </div>
              )}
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
              {files.length > 0 && <LeftOut files={files} landed={landing?.status === "done"} later={onTurnFile !== undefined} onTurn={open && merges ? (done || sending ? "off" : turn) : undefined} />}
              {commenting && !done && (
                <div className={styles.hint}>
                  <span>Click a part of the card, or select words in it</span>
                  <Button size="small" look="ghost" onPress={() => comment(false)}>
                    Done
                  </Button>
                </div>
              )}
            </div>
            {/* One element wherever it stands, so that the field keeps the keyboard when the column comes. */}
            {(talk || open) && (
              <aside className={styles.side} aria-label={talk ? "Conversation" : "Answer"}>
                {talk && (
                  <>
                    <div className={styles.talkHead}>
                      <h2>Conversation</h2>
                      <IconButton
                        label="Hide the conversation"
                        onPress={() => {
                          known.current = notes.settle();
                          if (isFinding) closeFind();
                          fold(true);
                        }}
                      >
                        ›
                      </IconButton>
                    </div>
                    <Conversation
                      lines={lines}
                      isMates={isMates}
                      now={now}
                      links={links}
                      onOpenFile={pressFile}
                      questions={questions}
                      onOpenSent={(line, at) => void openSent(line, at)}
                      sought={sought ?? ""}
                      after={undelivered ?? (isAtWork ? "working" : undefined)}
                      notes={open ? notes : { ...notes, notes: NO_NOTES }}
                      off={done || sending}
                      onSend={send}
                      onGoTo={(id) => bodyFrame.current?.reveal(id)}
                    />
                  </>
                )}
                {open && own && !own.replies && (
                  <footer className={styles.onlyButtons}>
                    {count}
                    <div>
                      {buttons.map(({ id, button }) => (
                        <span key={id}>{button}</span>
                      ))}
                    </div>
                  </footer>
                )}
                {open && own?.replies !== false && (
                  <CardFoot
                    field={field}
                    above={
                      <>
                        {cue}
                        {!talk && undelivered !== undefined && <p role="status">{undelivered}</p>}
                      </>
                    }
                    words={words}
                    onWrite={setWords}
                    files={
                      onHandOver && {
                        chosen,
                        onAdd: addFiles,
                        onTakeAway(file) {
                          letGo(file);
                          setFileRefusal("");
                          keepChosen(chosen.filter((each) => each !== file));
                        },
                        over: drop.over,
                        refusal: fileRefusal,
                      }
                    }
                    off={done || sending}
                    unsent={waiting}
                    note={footNote}
                    count={count}
                    buttons={buttons}
                    onSend={send}
                  />
                )}
              </aside>
            )}
            {!open && (
              <div className={styles.closed}>
                {cue}
                <Outcome saved={saved} delivery={delivery} landing={landing} now={now} />
              </div>
            )}
          </div>
        </div>
        {!done && box && <NoteBox box={box} scroller={scroller} onWrite={notes.write} onAdd={() => close(true)} onSend={send} onCancel={() => close(false)} />}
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

const sizeWords = (bytes: number): string => (bytes < 1000 ? `${bytes} B` : bytes < 1_000_000 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** The room the chart takes from the body: as wide as beside the title, and from the body's top to the chart's foot, however tall the title is. */
function useChartInset(charted: boolean) {
  const title = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [inset, setInset] = useState(riskBodyInset);
  useLayoutEffect(() => {
    if (!charted || !title.current) return;
    const measure = () => {
      if (!title.current || !body.current) return;
      const row = getComputedStyle(title.current);
      const chartFoot = title.current.getBoundingClientRect().top + parseFloat(row.paddingTop) + riskChartBox().height;
      const width = parseFloat(row.paddingRight) - parseFloat(row.paddingLeft);
      const height = Math.max(0, Math.ceil(chartFoot - CHART_FOOT - BODY_AIR - body.current.getBoundingClientRect().top));
      setInset((now) => (now.width === width && now.height === height ? now : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(title.current);
    return () => observer.disconnect();
  }, [charted]);
  return { title, body, inset: charted ? inset : undefined };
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
