// How wide a card is, and where its thread goes. The sizes and the arithmetic are Infinitary's
// (`cardGeometry.ts` and `threadGeometry.ts`).

import type { Card } from "pomade-kit/cards";

/** The widths a card may ask for, by the name its file keeps. */
const ASKED_WIDTHS: Record<NonNullable<Card["width"]>, number> = { regular: 560, wide: 800, full: 1040 };

const THREAD_MIN = 288;
const THREAD_MAX = 360;
/** With less than this beside its thread a card is no card any more: the thread takes the body's place. */
const CARD_MIN = 400;

export type CardLayout = {
  card: number;
  /** The thread's column beside the card; 0 when it has none. */
  thread: number;
  /** `in-place`: the thread and the body take turns in the card. */
  home: "none" | "beside" | "in-place";
};

/** The user's width, or the card's own when that is more: a card only widens. */
export const wantedWidth = (chosen: number, asked: Card["width"]): number => Math.max(chosen, asked ? ASKED_WIDTHS[asked] : 0);

/** The columns in `room`, the width there is for the card and its thread together. */
export function cardLayout(room: number, wanted: number, hasThread: boolean): CardLayout {
  if (!hasThread) return { card: Math.min(wanted, room), thread: 0, home: "none" };
  const thread = Math.round(Math.min(THREAD_MAX, Math.max(THREAD_MIN, 0.4 * room)));
  if (room - thread < CARD_MIN) return { card: Math.min(wanted, room), thread: 0, home: "in-place" };
  return { card: Math.min(wanted, room - thread), thread, home: "beside" };
}
