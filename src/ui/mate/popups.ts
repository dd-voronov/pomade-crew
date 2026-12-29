// The popups of a Group Leader's screen, as Pomade holds them (`popups.*`): which one is Crew's own, and what the Owner's
// next step in them is. Pomade keeps which are open, what is beside each and how the two share the room. No screen here.

import { type PopupItem, type PopupMain, type PopupsState, type PopupView, samePopup } from "pomade-kit/protocol";

/** What the main popup holds: one Crew draws, or one Pomade does, a terminal or the frame of a session. */
export type MainItem = { kind: "card"; cardId: string } | { kind: "task"; projectId: string; taskId: string } | { kind: "group" } | { kind: "directions" } | { kind: "conversations" } | { kind: "terminal"; tabId: string } | PopupView;

export const NO_POPUPS: PopupsState = { main: null, beside: [], open: -1, swapped: false, expanded: null, card: null, views: [] };

const CARD = "card-";
const TASK = "task:";

/** A card goes by its own id: it is as long as a key may be, and starts as no other key does. */
export function popupOf(item: MainItem): PopupMain {
  switch (item.kind) {
    case "terminal":
    case "view":
      return item;
    case "card":
      return { kind: "card", key: item.cardId };
    case "task":
      return { kind: "card", key: `${TASK}${item.projectId}:${item.taskId}` };
    case "group":
    case "directions":
    case "conversations":
      return { kind: "card", key: item.kind };
  }
}

/** Undefined for none, and for one Crew never opens. */
export function itemOf(main: PopupMain | null): MainItem | undefined {
  if (main?.kind === "terminal" || main?.kind === "view") return main;
  if (main?.kind !== "card") return undefined;
  const { key } = main;
  if (key === "group" || key === "directions" || key === "conversations") return { kind: key };
  if (key.startsWith(CARD)) return { kind: "card", cardId: key };
  const [projectId, taskId] = key.startsWith(TASK) ? key.slice(TASK.length).split(":") : [];
  return projectId && taskId ? { kind: "task", projectId, taskId } : undefined;
}

export const isMain = ({ main }: PopupsState, item: MainItem): boolean => main !== null && samePopup(main, popupOf(item));

export type StepBack = { does: "shrink" } | { does: "return" } | { does: "close"; item?: PopupItem };

/** What Esc does: the popup that covers the other gives way, then the one beside closes, then the main one, which goes back first where it `cameFrom` another. */
export function stepBack({ main, beside, open, expanded }: PopupsState, cameFrom = false): StepBack | undefined {
  if (main === null) return undefined;
  if (expanded !== null) return { does: "shrink" };
  const item = beside[open];
  if (item) return { does: "close", item };
  return cameFrom ? { does: "return" } : { does: "close" };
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
