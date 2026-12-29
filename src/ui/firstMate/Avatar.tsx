// A stand-in for the First Mate until it gets its real look: a calm ball with a thin ring and two eyes. It is one element
// that moves and grows between its three places, so that the eye can follow it.

import type { ReactElement } from "react";

import styles from "./Avatar.module.css";

/** Where it looks: -1 to 1 to the side and down. */
export type Gaze = { x: number; y: number };
/** `big` while nothing is open or said, `smaller` beside a panel, the circle or a short reply, `mini` on top of the field while something takes the middle. */
export type AvatarForm = "big" | "smaller" | "mini";

/** The side of its box; the styles are drawn at this size. */
const BOX = 200;

export function Avatar({ x, y, size, gaze, thinks, asleep, form }: { x: number; y: number; size: number; gaze: Gaze; thinks: boolean; asleep: boolean; form: AvatarForm }): ReactElement {
  return (
    <div className={styles.avatar} data-form={form} data-thinks={thinks || undefined} data-asleep={asleep || undefined} style={{ transform: `translate(${x}px, ${y}px) scale(${size / BOX})` }} role="img" aria-label={asleep ? "First Mate, asleep" : "First Mate"}>
      <div className={styles.glow} />
      <div className={styles.floats}>
        <svg viewBox="-100 -100 200 200" aria-hidden="true">
          <defs>
            <radialGradient id="ball" cx="38%" cy="30%" r="78%">
              <stop offset="0" className={styles.ballA} />
              <stop offset="0.55" className={styles.ballB} />
              <stop offset="1" className={styles.ballC} />
            </radialGradient>
            <linearGradient id="ring" x1="0" x2="1">
              <stop offset="0" className={styles.ringA} />
              <stop offset="0.5" className={styles.ringB} />
              <stop offset="1" className={styles.ringA} />
            </linearGradient>
          </defs>
          <g transform="rotate(-16)">
            <path className={styles.ring} d="M-94 0A94 24 0 0 1 94 0" stroke="url(#ring)" />
          </g>
          <circle r="62" fill="url(#ball)" />
          <g transform="rotate(-16)">
            <path className={styles.ring} d="M94 0A94 24 0 0 1-94 0" stroke="url(#ring)" />
          </g>
          <g className={styles.eyes} style={{ transform: `translate(${gaze.x * 20}px, ${gaze.y * 17 - 6}px)` }}>
            <g className={styles.lids}>
              <rect x="-22" y="-13" width="12" height="26" rx="6" />
              <rect x="10" y="-13" width="12" height="26" rx="6" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
