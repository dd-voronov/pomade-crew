// How long the Owner had each card in front of them. A card's frame tells of the time it is in front, again and again
// while that lasts; here it becomes a line beside the card once it is over, since that file is synced and a line every few
// seconds is not worth a sync. Until then it is in the app's machine-local state, `reviewing.json`, so a stop loses none.
//
// Each Mac writes a file of its own, `<card-id>.reviews.<mac>.jsonl`, named by a code it keeps in its state (`mac-id`):
// two that show one card never write one file. The first line, `raised`, is there from the card's first moment, and tells a
// card nobody has looked at from one whose reviews were not recorded.

import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { cardPaths, type CardPlace } from "pomade-kit/cards";

import type { CardReviews as Reviews, ReviewSpan } from "../cards/times.ts";
import type { CardFiles } from "./cardFiles.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

/** A frame tells every 5 seconds (`src/ui/cards/reviewClock.ts`): one that was silent this long is gone. */
const SILENT_MS = 30_000;

export type CardReviews = {
  /** A new card is up. */
  raised(place: CardPlace, at: number): void;
  /** A frame tells of a span, named by `view`: how far it has come, or that it is over. */
  seen(place: CardPlace, view: string, span: ReviewSpan, over: boolean): void;
  /** What is kept of a card, a span that goes on here included. */
  of(place: CardPlace): Reviews;
  stop(): void;
};

type Running = { place: CardPlace; span: ReviewSpan };

/** The code of this Mac, made at the first ask. */
function macIdIn(state: string): string {
  const file = join(state, "mac-id");
  const kept = whenThere(() => readFileSync(file, "utf8"))?.trim();
  if (kept !== undefined && /^[0-9a-f]{8}$/.test(kept)) return kept;
  const made = randomBytes(4).toString("hex");
  mkdirSync(state, { recursive: true });
  writeWhole(file, `${made}\n`);
  return made;
}

const isSamePlace = (a: CardPlace, b: CardPlace): boolean => cardPaths(a).card === cardPaths(b).card;

export function cardReviews({ files, state, silentMs = SILENT_MS }: { files: Pick<CardFiles, "addReview" | "reviews">; state: string; silentMs?: number }): CardReviews {
  const mac = macIdIn(state);
  const file = join(state, "reviewing.json");
  const running = new Map<string, Running>();
  const timers = new Map<string, NodeJS.Timeout>();

  const keep = (): void => writeWhole(file, `${JSON.stringify([...running.values()])}\n`);
  const end = (view: string): void => {
    clearTimeout(timers.get(view));
    timers.delete(view);
    const over = running.get(view);
    if (!over) return;
    files.addReview(over.place, mac, { kind: "review", ...over.span });
    running.delete(view);
    keep();
  };

  /** Those a stop of the backend left. */
  const left = (): Running[] => {
    try {
      return JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "[]") as Running[];
    } catch {
      return [];
    }
  };
  left().forEach((each, at) => running.set(`left-${at}`, each));
  for (const view of [...running.keys()]) end(view);

  return {
    raised: (place, at) => files.addReview(place, mac, { kind: "raised", at }),
    seen(place, view, span, over) {
      running.set(view, { place, span });
      if (over) return end(view);
      keep();
      clearTimeout(timers.get(view));
      timers.set(view, setTimeout(() => end(view), silentMs));
    },
    of(place) {
      const lines = files.reviews(place);
      return {
        whole: lines.some(({ kind }) => kind === "raised"),
        spans: [
          ...lines.flatMap((line) => (line.kind === "review" ? [{ from: line.from, to: line.to }] : [])),
          ...[...running.values()].flatMap((each) => (isSamePlace(each.place, place) ? [each.span] : [])),
        ],
      };
    },
    stop() {
      for (const view of [...running.keys()]) end(view);
    },
  };
}
