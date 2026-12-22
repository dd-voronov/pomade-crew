// The place of the popups over the stage: the main one when it is Crew's, and the row under them. What is beside it, and
// a main popup that is a terminal, Pomade draws over this frame. A head is dragged to swap the two sides.

import type { PopupRect } from "pomade-kit/protocol";
import { type PointerEvent, type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";

import styles from "./PopupPlace.module.css";

/** A head moved less than this was pressed, not dragged. */
const DRAG_FROM = 6;
/** Of the width of both: this far, and the two swap. */
const SWAP_AT = 0.25;
/**
 * The pointer may go on over a popup Pomade draws without a word to this frame, not even of the drag's end. So a card
 * that is held still this long goes back to its place, and follows again with the next move.
 */
const REST_MS = 800;

export type PopupPlaceProps = {
  /** Names the main popup: another takes the keyboard. Undefined for one that Pomade draws, which has it. */
  mainKey: string | undefined;
  main: ReactNode;
  /** Where the main popup goes, in the frame; null when it is alone and has the whole area. */
  at: PopupRect | null;
  /** The other popup covers it. */
  covered: boolean;
  /** Another is beside it: the two can swap. */
  two: boolean;
  /** The row under the popups. */
  nav: ReactNode;
  onSwap: () => void;
  onClear: () => void;
};

export function PopupPlace({ mainKey, main, at, covered, two, nav, onSwap, onClear }: PopupPlaceProps): ReactElement {
  const place = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (mainKey !== undefined) place.current?.focus({ preventScroll: true });
  }, [mainKey]);
  const { by, onPointerDown } = useSwap(area, two, onSwap);

  return (
    <div
      ref={place}
      className={styles.place}
      tabIndex={-1}
      role="group"
      aria-label="Open popups"
      onClick={({ target }) => {
        if (target instanceof Element && !target.closest("[data-popup], button")) onClear();
      }}
    >
      <div ref={area} className={styles.area} data-moving={by !== undefined || undefined}>
        {/* One element wherever it is: a frame that moves in the page is loaded anew. */}
        <div
          className={styles.main}
          data-two={two || undefined}
          data-covered={covered || undefined}
          data-dragged={by !== undefined || undefined}
          style={{ ...(at ? { position: "fixed", ...at } : {}), ...(by === undefined ? {} : { transform: `translateX(${by}px)` }) }}
          onPointerDown={onPointerDown}
        >
          {main}
        </div>
      </div>
      <div className={styles.nav}>{nav}</div>
    </div>
  );
}

function useSwap(area: { readonly current: HTMLElement | null }, two: boolean, onSwap: () => void) {
  /** How far the head was dragged. */
  const [by, setBy] = useState<number>();
  /** Ends the drag that is under way. */
  const end = useRef<() => void>(undefined);
  useEffect(() => () => end.current?.(), [two]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!two || event.button !== 0 || !(event.target instanceof Element) || event.target.closest("button")) return;
    const head = event.target.closest("header");
    if (!head) return;
    end.current?.();
    const { pointerId, clientX: from } = event;
    // The head takes it, so the click that ends a drag is one on the popup, not on the ground around it.
    head.setPointerCapture(pointerId);
    const heard = new AbortController();
    let rest: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(rest);
      heard.abort();
      end.current = undefined;
      setBy(undefined);
    };
    end.current = stop;
    // On the window: the head may be drawn anew meanwhile, and what its capture ends with is then told to the page.
    const on = (type: "pointermove" | "pointerup" | "pointercancel" | "lostpointercapture", does: (at: number, pressed: boolean) => void) =>
      window.addEventListener(type, (each) => each.pointerId === pointerId && does(each.clientX, (each.buttons & 1) === 1), { signal: heard.signal });
    let moves = false;
    on("pointermove", (at, pressed) => {
      // Its end was not told: it came over what Pomade draws.
      if (!pressed) return stop();
      moves ||= Math.abs(at - from) > DRAG_FROM;
      if (!moves) return;
      setBy(at - from);
      clearTimeout(rest);
      rest = setTimeout(() => setBy(undefined), REST_MS);
    });
    on("pointerup", (at) => {
      if (moves && Math.abs(at - from) > (area.current?.clientWidth ?? Infinity) * SWAP_AT) onSwap();
      stop();
    });
    on("pointercancel", stop);
    on("lostpointercapture", stop);
  };
  return { by, onPointerDown };
}
