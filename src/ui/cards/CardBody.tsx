// A card's body in its own frame: the agent's HTML drawn as it wrote it, contained by `body/containment.ts`.
// The frame is as tall as its content, so the card scrolls and the frame never does.

import type { CardAnswer } from "pomade-kit/cards";
import { type HostMessage, type PageMark, type PageMessage, pageCommentsPost, readPageMessages } from "pomade-kit/page-comments";
import { type ReactElement, type Ref, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";

import { pageTheme, useTheme } from "../core/theme";
import type { BodyCommand, BodyMessage, BodyReading, QuestionStep } from "./body/bridge";
import { FRAME_SANDBOX } from "./body/containment";
import { bodyDocument, type BodyParts } from "./body/document";
import { hasCritique } from "./body/planWords";
import styles from "./CardBody.module.css";

/** Until the body says its height: two lines. */
const FIRST_HEIGHT = 48;
/** How long a body may take to say what it holds. */
const READ_MS = 2000;

/** A point of the window. */
export type Point = { x: number; y: number };

export type CardBodyHandle = {
  /** The questions as they are answered now; undefined when the body does not say. */
  read(): Promise<BodyReading | undefined>;
  /** Puts the keyboard in the first question that still needs an answer. */
  showUnanswered(): void;
  /** Shows another question. */
  step(to: QuestionStep): void;
  /** Asks for the line on a plan's critique, now or as soon as a body with one is drawn. */
  showCritique(): void;
  /** Asks for the part with this mark: `onReveal` then tells where it is. */
  reveal(mark: string): void;
  deselect(): void;
  /** Marks the words in the body, also in one drawn anew; `onFound` then tells in how many places they are. */
  find(words: string): void;
  /** Marks place number `at` as the one the user is at; with `moves` it is brought into sight. */
  stand(at: number, moves: boolean): void;
};

export type CardBodyProps = Omit<BodyParts, "inset" | "theme"> & {
  title: string;
  ref?: Ref<CardBodyHandle>;
  /** The room at the top right the body's first lines keep clear; its height may change as the card is laid out. */
  inset?: { width: number; height: number } | undefined;
  /** Answers given so far, for a body that is drawn anew: by name, where it still asks the same. */
  given: readonly CardAnswer[];
  /** After each change of an answer. */
  onAnswers: (reading: BodyReading) => void;
  /** A part of the body has to be seen: its top and height within the frame. */
  onReveal: (frame: HTMLElement, part: { top: number; height: number }) => void;
  onFound: (words: string, count: number) => void;
  /** A press on a link; without the callback it does nothing. */
  onOpenLink?: ((href: string) => void) | undefined;
  /** A press on a file's name, by its number in `links`, at a point under it; `apart`: with Cmd. */
  onOpenFile?: ((link: number, at: Point, apart: boolean) => void) | undefined;
  /** A press on a kept picture, by its `src` in the body, and a right-click on one. */
  onOpenPicture: (src: string) => void;
  onPictureMenu: (src: string, at: Point) => void;
  /** The user did something in the body. */
  onActed?: (() => void) | undefined;
  /** The parts the user's comments are on. */
  marks: readonly PageMark[];
  /** Comment mode: a click picks a part of the body and does nothing else, and a drag selects words. */
  pointing: boolean;
  /** What the kit's page script tells of an open card's body; `frame` is where its boxes are measured from. */
  onPage: (message: PageMessage, frame: HTMLElement) => void;
};

export function CardBody({ title, ref, body, strip, inset, locked, picks, pictures, links, given, onAnswers, onReveal, onFound, onOpenLink, onOpenFile, onOpenPicture, onPictureMenu, onActed, marks, pointing, onPage }: CardBodyProps): ReactElement {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(FIRST_HEIGHT);
  const { lead, trail } = strip;
  const isInset = inset !== undefined;
  const { width: insetWidth = 0, height: insetHeight = 0 } = inset ?? {};
  const theme = useTheme();

  // The document is made once a body, in the theme of that moment. A new theme and the inset's size are told to the frame:
  // to load it again would lose what the user typed in it.
  const document = useMemo(
    () =>
      bodyDocument({
        body,
        strip: { lead, trail },
        locked,
        inset: isInset,
        picks,
        pictures,
        links,
        theme: pageTheme(),
      }),
    [body, lead, trail, locked, isInset, picks, pictures, links],
  );

  const tell = (command: BodyCommand) => {
    // The frame has an origin of its own that no address names.
    frame.current?.contentWindow?.postMessage({ crewBody: command }, "*");
  };
  useLayoutEffect(() => {
    if (isInset) tell({ type: "inset", width: insetWidth, height: insetHeight });
  }, [isInset, insetWidth, insetHeight]);
  useLayoutEffect(() => tell({ type: "theme", theme }), [theme]);

  const tellPage = (message: HostMessage) => {
    frame.current?.contentWindow?.postMessage(pageCommentsPost(message), "*");
  };
  useEffect(() => tellPage({ type: "marks", marks: [...marks] }), [marks]);
  /** The script answers each `mode`: this many answers are on their way, and say nothing new. */
  const modeAnswers = useRef(0);
  const tellMode = useCallback((on: boolean) => {
    modeAnswers.current += 1;
    tellPage({ type: "mode", on });
  }, []);
  const toldMode = useRef(false);
  useEffect(() => {
    if (toldMode.current === pointing) return;
    toldMode.current = pointing;
    tellMode(pointing);
  }, [pointing, tellMode]);
  useEffect(() => {
    const hear = (event: MessageEvent<unknown>) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      for (const message of readPageMessages(event.data)) {
        if (message.type === "ready") {
          // A body that is drawn anew knows nothing of either.
          tellPage({ type: "marks", marks: [...marks] });
          modeAnswers.current = 0;
          if (pointing) tellMode(true);
        } else if (message.type === "mode" && modeAnswers.current > 0) modeAnswers.current -= 1;
        else onPage(message, frame.current);
      }
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [marks, pointing, onPage, tellMode]);

  const critique = useRef({ isDrawn: false, isWanted: false });
  useLayoutEffect(() => {
    critique.current.isDrawn = false;
  }, [document]);
  const sought = useRef({ words: "", at: -1 });
  const reads = useRef({ last: 0, waiting: new Map<number, (reading: BodyReading) => void>() });
  useImperativeHandle(
    ref,
    () => ({
      read: () =>
        new Promise((done) => {
          const { waiting } = reads.current;
          const seq = ++reads.current.last;
          const settle = (reading?: BodyReading) => {
            clearTimeout(late);
            waiting.delete(seq);
            done(reading);
          };
          const late = setTimeout(settle, READ_MS);
          waiting.set(seq, settle);
          tell({ type: "read", seq });
        }),
      showUnanswered() {
        frame.current?.focus({ preventScroll: true });
        tell({ type: "showUnanswered" });
      },
      step: (to) => tell({ type: "step", to }),
      showCritique() {
        if (critique.current.isDrawn) tell({ type: "showCritique" });
        else critique.current.isWanted = true;
      },
      reveal: (id) => tellPage({ type: "reveal", id }),
      deselect: () => tell({ type: "deselect" }),
      find(words) {
        sought.current = { words, at: -1 };
        tell({ type: "find", words });
      },
      stand(at, moves) {
        sought.current.at = at;
        tell({ type: "stand", at, moves });
      },
    }),
    [],
  );

  useEffect(() => {
    const hear = (event: MessageEvent<{ crewCard?: BodyMessage } | null>) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      const said = event.data?.crewCard;
      switch (said?.type) {
        case "size":
          if (Number.isFinite(said.height)) setHeight(Math.max(0, said.height));
          break;
        case "answers": {
          const reading = { answers: said.answers, unanswered: said.unanswered, counts: said.counts };
          onAnswers(reading);
          if (said.seq !== undefined) reads.current.waiting.get(said.seq)?.(reading);
          break;
        }
        case "reveal":
          onReveal(frame.current, { top: said.top, height: said.height });
          break;
        case "found":
          onFound(said.words, said.count);
          break;
        case "link":
          onOpenLink?.(said.href);
          break;
        case "file": {
          const { left, top } = frame.current.getBoundingClientRect();
          onOpenFile?.(said.link, { x: left + said.x, y: top + said.y }, said.meta);
          break;
        }
        case "picture":
          onOpenPicture(said.src);
          break;
        case "pictureMenu": {
          const { left, top } = frame.current.getBoundingClientRect();
          onPictureMenu(said.src, { x: left + said.x, y: top + said.y });
          break;
        }
        case "acted":
          onActed?.();
          break;
        case "key": {
          const { key, code, metaKey, ctrlKey, altKey, shiftKey, repeat } = said;
          // The kit forwards the page's own shortcuts to Pomade; one pressed in the body becomes the page's.
          window.dispatchEvent(new KeyboardEvent("keydown", { key, code, metaKey, ctrlKey, altKey, shiftKey, repeat, cancelable: true }));
          break;
        }
        case undefined:
      }
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [onAnswers, onReveal, onFound, onOpenLink, onOpenFile, onOpenPicture, onPictureMenu, onActed]);

  return (
    <iframe
      ref={frame}
      className={styles.frame}
      title={`${title} body`}
      sandbox={FRAME_SANDBOX}
      scrolling="no"
      srcDoc={document}
      style={{ height }}
      onLoad={() => {
        // It may have changed while the document loaded.
        tell({ type: "theme", theme });
        if (isInset) tell({ type: "inset", width: insetWidth, height: insetHeight });
        if (!locked) tell({ type: "fill", answers: [...given] });
        if (sought.current.words !== "") {
          tell({ type: "find", words: sought.current.words });
          tell({ type: "stand", at: sought.current.at, moves: false });
        }
        critique.current.isDrawn = hasCritique(body);
        if (!critique.current.isDrawn || !critique.current.isWanted) return;
        critique.current.isWanted = false;
        tell({ type: "showCritique" });
      }}
    />
  );
}
