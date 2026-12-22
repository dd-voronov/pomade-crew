// How wide a card is. The sizes are Infinitary's (`cardGeometry.ts`).

import type { Card } from "pomade-kit/cards";

/** The widths a card may ask for, by the name its file keeps. */
const ASKED_WIDTHS: Record<NonNullable<Card["width"]>, number> = { regular: 560, wide: 800, full: 1040 };

/** The most the conversation's column takes: a card grows by it. `CardView.module.css` says when the column is beside the card's text. */
export const CONVERSATION_WIDTH = 360;

/** The user's width, or the card's own when that is more: a card only widens. */
export const wantedWidth = (chosen: number, asked: Card["width"]): number => Math.max(chosen, asked ? ASKED_WIDTHS[asked] : 0);
