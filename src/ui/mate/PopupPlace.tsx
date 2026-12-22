// The place of the popups over the stage: the main one when it is Crew's, and the row under them. What is beside it, and
// a main popup that is a terminal, Pomade draws over this frame. A head is dragged to swap the two sides.

import type { PopupRect } from "pomade-kit/protocol";
import { type PointerEvent, type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";

import styles from "./PopupPlace.module.css";

/** A head moved less than this was pressed, not dragged. */
const DRAG_FROM = 6;
/** Of the width of both: this far, and the two swap. */
const SWAP_AT = 0.25;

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
  const { by, handlers } = useSwap(area, two, onSwap);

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
          {...handlers}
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
  const from = useRef<number>(undefined);
  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!two || event.button !== 0 || !(event.target instanceof Element) || event.target.closest("button")) return;
      const head = event.target.closest("header");
      if (!head) return;
      from.current = event.clientX;
      // The head takes it, so the click that ends a drag is one on the popup, not on the ground around it.
      head.setPointerCapture(event.pointerId);
    },
    onPointerMove: ({ clientX }: PointerEvent<HTMLElement>) => {
      if (from.current === undefined) return;
      const moved = clientX - from.current;
      if (by !== undefined || Math.abs(moved) > DRAG_FROM) setBy(moved);
    },
    onPointerUp: ({ clientX }: PointerEvent<HTMLElement>) => {
      if (from.current !== undefined && Math.abs(clientX - from.current) > (area.current?.clientWidth ?? Infinity) * SWAP_AT) onSwap();
    },
    onLostPointerCapture: () => {
      from.current = undefined;
      setBy(undefined);
    },
  };
  return { by, handlers };
}
