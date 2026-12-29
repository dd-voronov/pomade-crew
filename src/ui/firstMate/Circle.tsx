// All that waits, around the First Mate: each card as a mini-message with what is needed, its name and where it is from.
// It is for choosing what to take first, so no words are cut: what has no room goes behind "+N more".

import { type CSSProperties, type ReactElement, useLayoutEffect, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { GroupLine } from "../../firstMate/api";
import { plural } from "../session/heldLines";
import { type Laid, placesAround } from "./places";
import styles from "./Circle.module.css";
import { GroupIcon, KindWord } from "./parts";
import { keyOf, projectOf, waitingCards } from "./standing";

const MOST = 8;
const [NARROWEST, WIDEST] = [140, 212];
const STEP_MS = 28;

export type CircleProps = {
  groups: readonly GroupLine[];
  room: { w: number; h: number };
  /** The First Mate's size, in the middle. */
  mate: number;
  onOpen: (groupId: string, cardId: string, from: DOMRect) => void;
  onMore: () => void;
};

export function Circle({ groups, room: { w, h }, mate, onOpen, onMore }: CircleProps): ReactElement {
  const all = waitingCards(groups);
  const shown = all.slice(0, MOST);
  const width = Math.max(NARROWEST, Math.min(WIDEST, Math.floor((w - 14) / 2)));
  const list = useRef<HTMLUListElement>(null);
  const [laid, setLaid] = useState<Laid>();
  const words = JSON.stringify(shown.map((each) => [keyOf(each), each.card.title, each.group.name, projectOf(each)]));
  useLayoutEffect(() => {
    if (!list.current || w === 0) return;
    const heights = [...list.current.children].map((each) => (each as HTMLElement).offsetHeight);
    for (let count = heights.length; count > 0; count -= 1) {
      const found = placesAround(heights.slice(0, count), width, { w, h }, mate, all.length > count);
      if (found || count === 1) return setLaid(found ?? { boxes: [] });
    }
  }, [words, all.length, w, h, width, mate]);
  const hasFocused = useRef(false);
  useLayoutEffect(() => {
    if (!laid || hasFocused.current) return;
    hasFocused.current = true;
    list.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [laid]);
  const left = all.length - (laid ? Math.min(laid.boxes.length, shown.length) : 0);
  const middle = { x: w / 2, y: h / 2 };
  return (
    <div className={styles.circle} role="group" aria-label={`${plural(all.length, "card")} that wait for you, the oldest first`}>
      {laid?.ring && (
        <svg className={styles.orbit} aria-hidden="true">
          <ellipse cx={middle.x} cy={middle.y} rx={laid.ring.rx} ry={laid.ring.ry} />
        </svg>
      )}
      <ul ref={list}>
        {shown.map((each, at) => {
          const { card, group } = each;
          const { x, y } = laid?.boxes[at] ?? middle;
          const project = projectOf(each);
          return (
            <li key={keyOf(each)} data-laid={laid?.boxes[at] !== undefined || undefined} style={{ width, left: x, top: y, "--dx": `${middle.x - x}px`, "--dy": `${middle.y - y}px`, animationDelay: `${at * STEP_MS}ms` } as CSSProperties}>
              <button type="button" className={styles.mini} onClick={({ currentTarget }) => onOpen(group.id, card.id, currentTarget.getBoundingClientRect())}>
                <KindWord kind={card.kind} />
                <strong>{withoutCodeMarks(card.title)}</strong>
                <span className={styles.miniFrom}>
                  <GroupIcon icon={group.icon} /> {group.name}
                  {project !== undefined && ` ·\u00a0${project}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {laid && left > 0 && (
        <button type="button" className={styles.more} style={laid.beside ? { left: middle.x + mate / 2 + 52, top: middle.y - 13 } : { left: middle.x, top: middle.y + mate / 2 + 10 }} onClick={onMore}>
          +{left} more
        </button>
      )}
    </div>
  );
}
