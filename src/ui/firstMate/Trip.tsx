// The way from the First Mate to a Group Leader: its flag flies from the press to where it will stand on the group's
// screen, while the First Mate's screen leaves.

import { type ReactElement, useEffect, useRef } from "react";

import { FlagIcon } from "../core/icons";
import styles from "./Trip.module.css";

export const isStill = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const TRIP_MS = 640;
/** The Group Leader stands in the middle of what its Inbox leaves free, a little above half. */
const INBOX = 300;
const HIGH = 0.435;

export function Trip({ from }: { from: DOMRect }): ReactElement {
  const flag = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
    const place = (left: number, top: number, size: number): string => `translate(${left}px, ${top}px) scale(${size})`;
    const flies = flag.current?.animate(
      [
        { transform: place(x, y, 0.35), opacity: 0 },
        { transform: place(x, y - 6, 0.6), opacity: 1, offset: 0.22 },
        { transform: place(Math.max(innerWidth - INBOX, innerWidth / 2) / 2, innerHeight * HIGH, 1), opacity: 1 },
      ],
      { duration: TRIP_MS, easing: "cubic-bezier(0.4, 0, 0.1, 1)", fill: "forwards" },
    );
    return () => flies?.cancel();
  }, [from]);
  return (
    <>
      <div className={styles.ground} aria-hidden="true" />
      <div ref={flag} className={styles.flag} aria-hidden="true">
        <span>
          <FlagIcon size={42} />
        </span>
      </div>
    </>
  );
}
