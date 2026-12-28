// One press does one thing. What a press brings up often stands where the pressed button was, so the second click of a
// double-click, or an Enter that is held, would press something the Owner has not seen. Two rules hold such a press back,
// before any part of the page hears of it:
//
// - A press that goes on from the one before, at the same place or with the same key, does nothing.
// - What came by itself takes no press until it has been there for a moment and the presses before it have ended.
//
// Nothing on the page shows that a press is held back.

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/** Presses closer together than this are one. */
const SERIES_MS = 500;
/** Nobody has read what came less than this ago. */
const UNSEEN_MS = 700;
/** The pointer moves a little within a double-click. */
const SAME_PLACE = 6;

const CONTROL = 'button, a[href], summary, label, select, input:is([type="checkbox"], [type="radio"]), [role="menuitem"]';
/** A double-click in a text selects a word. */
const TEXT = 'textarea, input:not([type="checkbox"], [type="radio"]), [contenteditable]';
/** On a control that is meant to be pressed many times in a row. */
export const PRESSED_IN_A_ROW = { "data-in-a-row": "" };

type Arrival = { element: Element; at: number };
const arrivals = new Set<Arrival>();
/** When the page was pressed last, on the clock of `performance.now`. */
let pressedAt = -Infinity;

/** What of the arrivals the target is in, when it takes no press at `at`; `before` is the press before this one. */
const isUnseen = (target: Element, at: number, before: number): boolean => [...arrivals].some((arrival) => arrival.element.contains(target) && (at - arrival.at < UNSEEN_MS || at - before < SERIES_MS));

function seen(target: Element): void {
  for (const arrival of arrivals) if (arrival.element.contains(target)) arrivals.delete(arrival);
}

let lastShortcut: { at: number; code: string } | undefined;
/**
 * Whether a shortcut that presses something in `element` does so: by the rules above, and not while the key is held or the
 * element is new. For whoever hears the shortcut, once each time.
 */
export function takesKeyPress(element: Element, { code, repeat }: Pick<KeyboardEvent, "code" | "repeat">): boolean {
  const at = performance.now();
  const goesOn = repeat || (lastShortcut?.code === code && at - lastShortcut.at < SERIES_MS);
  const before = pressedAt;
  lastShortcut = { at, code };
  pressedAt = at;
  if (goesOn || element.closest("[data-unseen]") || isUnseen(element, at, before)) return false;
  seen(element);
  return true;
}

/** Holds back such presses in the whole page. */
export function holdPresses(page: Window): void {
  /** `began`: what the first press of the series was on. */
  let last: { at: number; x: number; y: number; row: Element | null; began: Element } | undefined;
  let lastKey: { at: number; key: string } | undefined;
  /** Whether the press of the pointer that is under way is held back. */
  let held = false;
  const drop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  page.addEventListener(
    "mousedown",
    (event) => {
      const { target, timeStamp: at, clientX: x, clientY: y, detail } = event;
      if (event.button !== 0 || !(target instanceof Element)) return;
      const row = target.closest("[data-in-a-row]");
      const goesOn = last !== undefined && (detail > 1 || (at - last.at < SERIES_MS && Math.hypot(x - last.x, y - last.y) <= SAME_PLACE)) && !(row && row === last.row);
      held = target.closest(TEXT) === null && (goesOn || isUnseen(target, at, pressedAt));
      const began = goesOn && last ? last.began : target;
      last = { at, x, y, row, began };
      pressedAt = at;
      if (!held) seen(target);
      // A double-click on a text selects a word, but not in what the first press of it brought up.
      else if (target.closest(CONTROL) || target !== began) drop(event);
    },
    true,
  );
  page.addEventListener(
    "click",
    (event) => {
      const { target, timeStamp: at } = event;
      if (!event.isTrusted || !(target instanceof Element)) return;
      // One of the keyboard's has no count. What came between the press and its end is as unseen as before it.
      if ((held && event.detail > 0) || (target.closest(CONTROL) && isUnseen(target, at, -Infinity))) drop(event);
    },
    true,
  );
  page.addEventListener(
    "keydown",
    (event) => {
      const { target, key, timeStamp: at } = event;
      if (key !== "Enter" && key !== " ") {
        lastKey = undefined;
        return;
      }
      if (!event.isTrusted || !(target instanceof Element)) return;
      const goesOn = event.repeat || (lastKey?.key === key && at - lastKey.at < SERIES_MS);
      const before = pressedAt;
      lastKey = { at, key };
      pressedAt = at;
      if (!target.closest(CONTROL)) return;
      if (goesOn || isUnseen(target, at, before)) drop(event);
      else seen(target);
    },
    true,
  );
}

/** Notes that something new stands in `element`; `byItself` when no press of the Owner's asked for it. Undone by what it gives. */
function arrive(element: HTMLElement, byItself: boolean): () => void {
  const arrival = { element, at: performance.now() };
  if (byItself) arrivals.add(arrival);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A press in a card's body is not heard here, so its frame takes none meanwhile (`base.css`).
  const settle = () => {
    const left = Math.max(pressedAt + SERIES_MS, byItself ? arrival.at + UNSEEN_MS : 0) - performance.now();
    if (left > 0) timer = setTimeout(settle, left);
    else delete element.dataset.unseen;
  };
  element.dataset.unseen = "";
  settle();
  return () => {
    clearTimeout(timer);
    arrivals.delete(arrival);
    delete element.dataset.unseen;
  };
}

/**
 * Holds back presses on what `holder` shows, from when it is drawn: `version` names it, undefined while it takes none.
 * Another version came by itself; whether the first one did is `cameByItself`.
 */
export function useArrival(holder: RefObject<HTMLElement | null>, version: number | undefined, cameByItself: boolean): void {
  const arrived = useRef<{ element: HTMLElement; version: number; undo: () => void }>(undefined);
  useLayoutEffect(() => {
    const element = holder.current;
    const before = arrived.current;
    if (!element || version === undefined || (before?.version === version && before.element === element)) return;
    before?.undo();
    arrived.current = { element, version, undo: arrive(element, before === undefined ? cameByItself : before.version !== version) };
  });
  useEffect(
    () => () => {
      arrived.current?.undo();
      arrived.current = undefined;
    },
    [],
  );
}
