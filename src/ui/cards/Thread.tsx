// What was said on a card, oldest first. Its rows and how it keeps the reader's place are Infinitary's
// (`CardThread.tsx`).

import type { CardMessageWho } from "pomade-kit/cards";
import { type ReactElement, useLayoutEffect, useRef } from "react";

import type { CardFileLink, CardLine } from "../../cards/api";
import { fullTime, shortTime } from "../core/time";
import { Linked, type OnOpenFile } from "./Linked";
import styles from "./Thread.module.css";

const WHO: Record<CardMessageWho, string> = { captain: "you", crewmate: "agent", firstmate: "mate", host: "app" };

/** This near its foot the list follows what is new. */
const FOOT = 24;

export function Thread({ lines, now, links, onOpenFile }: { lines: readonly CardLine[]; now: number; links: readonly CardFileLink[]; onOpenFile: OnOpenFile }): ReactElement {
  const list = useRef<HTMLDivElement>(null);
  const atFoot = useRef(true);
  const drawn = useRef(0);
  const count = lines.length;
  useLayoutEffect(() => {
    const box = list.current;
    const first = box?.children[drawn.current];
    // New lines taller than the list start at the first of them; the browser stops at the foot by itself.
    if (box && atFoot.current && first instanceof HTMLElement) box.scrollTop = drawn.current === 0 ? box.scrollHeight : first.offsetTop;
    drawn.current = count;
  }, [count]);
  return (
    <div
      ref={list}
      className={styles.lines}
      role="log"
      aria-label="Thread"
      tabIndex={0}
      onScroll={({ currentTarget: box }) => (atFoot.current = box.scrollHeight - box.scrollTop - box.clientHeight <= FOOT)}
    >
      {lines.map(({ number, who, text, at }) => (
        <div key={number} className={styles.line} data-who={who}>
          <span className={styles.who}>{WHO[who]}</span>
          <p>
            <Linked text={text} links={links} onOpenFile={onOpenFile} />
            <time title={fullTime(at)}>{shortTime(at, now)}</time>
          </p>
        </div>
      ))}
    </div>
  );
}
