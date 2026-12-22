// Which popups are open on a first mate's screen, and where. No screen here: each change gives the next state.
//
// The main popup holds a card, a task, the group or its directions. Beside it is a stack: one part open, the others rolled up to a line
// each, a terminal first. What was beside a main popup, and how the two were placed, is kept until its card is answered.

/** What can stand beside the main popup. */
export type BesideItem =
  /** The terminal of a task's crewmate. */
  | { kind: "terminal"; projectId: string; taskId: string }
  /** A file, by its path from the workspace's folder. */
  | { kind: "file"; projectId: string; path: string };

export type MainItem = { kind: "card"; projectId: string; cardId: string } | { kind: "task"; projectId: string; taskId: string } | { kind: "group" } | { kind: "directions" };

export type Beside = { items: readonly BesideItem[]; open: number };

/** What is beside a main popup and how the two share the room: the main one's part of the width, and whether it is at the right. */
type Placing = { beside: Beside | undefined; share: number; swapped: boolean };

export type Popups = Placing & {
  main: MainItem | undefined;
  /** The one that covers the other. */
  whole: "main" | "beside" | undefined;
  /** Whether "Waiting on you" is shown. */
  list: boolean;
  answered: boolean;
  /** By `keyOf`, for the main popups that are not open now. */
  kept: Readonly<Record<string, Placing>>;
};

const FRESH: Placing = { beside: undefined, share: 0.5, swapped: false };
export const NO_POPUPS: Popups = { ...FRESH, main: undefined, whole: undefined, list: true, answered: false, kept: {} };

/** The narrowest a popup gets when two share the room. */
const SHARE_MIN = 0.3;

export const keyOf = (item: MainItem | BesideItem): string => {
  switch (item.kind) {
    case "card":
      return `card:${item.projectId}/${item.cardId}`;
    case "task":
      return `task:${item.projectId}/${item.taskId}`;
    case "group":
    case "directions":
      return item.kind;
    case "terminal":
      return `terminal:${item.projectId}/${item.taskId}`;
    case "file":
      return `file:${item.path}`;
  }
};

const keep = ({ main, beside, share, swapped, kept }: Popups): Popups["kept"] => (main ? { ...kept, [keyOf(main)]: { beside, share, swapped } } : kept);

/** Opens one as the main popup, with what was beside it last time. */
export function openMain(popups: Popups, main: MainItem): Popups {
  const kept = keep(popups);
  return { ...popups, ...(kept[keyOf(main)] ?? FRESH), main, kept, whole: undefined };
}

/** Closes all. Nothing stops by it, and each comes back as it was. */
export const clear = (popups: Popups): Popups => ({ ...popups, ...FRESH, kept: keep(popups), main: undefined, whole: undefined });

/** Opens one beside the main popup, or unrolls it when it is there. The list gives way, and only the Owner brings it back. */
export function openBeside(popups: Popups, item: BesideItem): Popups {
  if (!popups.main) return popups;
  const items = popups.beside?.items ?? [];
  const there = items.findIndex((each) => keyOf(each) === keyOf(item));
  const next = there >= 0 ? { items, open: there } : item.kind === "terminal" ? { items: [item, ...items.filter(({ kind }) => kind !== "terminal")], open: 0 } : { items: [...items, item], open: items.length };
  return { ...popups, beside: next, whole: undefined, list: false };
}

export const unroll = (popups: Popups, at: number): Popups => (popups.beside ? { ...popups, beside: { ...popups.beside, open: at }, whole: undefined } : popups);

export function closeBeside(popups: Popups, at: number): Popups {
  if (!popups.beside) return popups;
  const { open } = popups.beside;
  const items = popups.beside.items.filter((_, index) => index !== at);
  return { ...popups, whole: undefined, beside: items.length === 0 ? undefined : { items, open: Math.min(open >= at ? Math.max(0, open - 1) : open, items.length - 1) } };
}

/** The card was answered: what was beside it goes, and `next` opens in its place, if one waits. */
export function answered(popups: Popups, card: MainItem, next: MainItem | undefined): Popups {
  const { [keyOf(card)]: _, ...kept } = popups.kept;
  // The Owner went to another popup while the answer was on its way.
  if (!popups.main || keyOf(popups.main) !== keyOf(card)) return { ...popups, kept };
  const closed: Popups = { ...popups, ...FRESH, main: undefined, whole: undefined, kept };
  return next ? openMain(closed, next) : closed;
}

/** The one after or before a card among those that wait, around the end. */
export function stepFrom<T>(waiting: readonly T[], at: number, by: 1 | -1): T | undefined {
  return waiting[(at + by + waiting.length) % waiting.length];
}

/** The one that opens once the card at `at` is answered: the next in its place, else the last. */
export const nextAfter = <T>(waiting: readonly T[], at: number): T | undefined => {
  const left = waiting.filter((_, index) => index !== at);
  return left[Math.min(Math.max(at, 0), left.length - 1)];
};

export const share = (popups: Popups, part: number): Popups => ({ ...popups, share: Math.min(1 - SHARE_MIN, Math.max(SHARE_MIN, part)) });
export const swap = (popups: Popups): Popups => ({ ...popups, swapped: !popups.swapped });
export const toggleWhole = (popups: Popups, which: "main" | "beside"): Popups => ({ ...popups, whole: popups.whole === which ? undefined : which });

/** What Esc does: the popup that covers the other gives way, then the one beside closes, then the main one. */
export function escape(popups: Popups): Popups {
  if (popups.whole) return { ...popups, whole: undefined };
  if (popups.beside) return closeBeside(popups, popups.beside.open);
  return clear(popups);
}
