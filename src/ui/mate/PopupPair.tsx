// The place of the popups: the main one, the stack beside it with a divider between them, and the row under them. A
// head is dragged to swap the two sides.

import { Fragment, type PointerEvent, type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";

import { KindTag } from "../core/Chip";
import { type Beside, type BesideItem, keyOf } from "./popups";
import styles from "./PopupPair.module.css";

/** A head moved less than this was pressed, not dragged. */
const DRAG_FROM = 6;
/** Of the width of both: this far, and the two swap. */
const SWAP_AT = 0.25;
const KEY_STEP = 0.05;

export type PopupPairProps = {
  /** Names the main popup: another takes the keyboard. */
  mainKey: string;
  main: ReactNode;
  /** The main popup covers the whole place. */
  mainWhole: boolean;
  beside: Beside | undefined;
  /** An item beside, open. */
  drawOpen: (item: BesideItem, at: number) => ReactNode;
  /** A rolled up item's line. */
  lineOf: (item: BesideItem) => { tag: string; name: string };
  share: number;
  swapped: boolean;
  /** The row under the popups. */
  nav: ReactNode;
  onShare: (share: number) => void;
  onSwap: () => void;
  onUnroll: (at: number) => void;
  onCloseBeside: (at: number) => void;
  onClear: () => void;
};

export function PopupPair({ mainKey, main, mainWhole, beside, drawOpen, lineOf, share, swapped, nav, onShare, onSwap, onUnroll, onCloseBeside, onClear }: PopupPairProps): ReactElement {
  const place = useRef<HTMLDivElement>(null);
  const pair = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    place.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => place.current?.focus({ preventScroll: true }), [mainKey]);

  const [resizing, setResizing] = useState(false);
  const { dragged, headHandlers } = useSwap(pair, beside !== undefined, onSwap);
  const shareAt = (x: number) => {
    const box = pair.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const part = (x - box.left) / box.width;
    onShare(swapped ? 1 - part : part);
  };
  const column = (which: "main" | "beside") => ({
    ...headHandlers(which),
    "data-dragged": dragged?.which === which || undefined,
    style: { flexGrow: beside ? (which === "main" ? share : 1 - share) : 1, ...(dragged?.which === which ? { transform: `translateX(${dragged.by}px)` } : {}) },
  });

  return (
    <div
      ref={place}
      className={styles.place}
      tabIndex={-1}
      role="group"
      aria-label="Open popups"
      onClick={({ target }) => {
        if (target instanceof Element && !target.closest("[data-popup], [data-roll], [role=separator], button")) onClear();
      }}
    >
      {/* The sides swap by their order on the screen alone: a frame that moves in the page is loaded anew. */}
      <div ref={pair} className={styles.pair} data-two={beside ? "" : undefined} data-swapped={swapped || undefined} data-moving={resizing || dragged ? "" : undefined}>
        <div className={styles.column} data-whole={mainWhole || undefined} {...column("main")}>
          {main}
        </div>
        {beside && (
          <>
            <div
              className={styles.divider}
              role="separator"
              aria-orientation="vertical"
              aria-label="Width of the two popups"
              aria-valuenow={Math.round(share * 100)}
              tabIndex={0}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                setResizing(true);
              }}
              onPointerMove={({ clientX }) => resizing && shareAt(clientX)}
              onLostPointerCapture={() => setResizing(false)}
              onKeyDown={({ key }) => {
                const by = key === "ArrowLeft" ? -KEY_STEP : key === "ArrowRight" ? KEY_STEP : 0;
                if (by !== 0) onShare(share + (swapped ? -by : by));
              }}
            />
            <div className={styles.column} {...column("beside")}>
              {beside.items.map((item, at) => {
                if (at === beside.open) return <Fragment key={keyOf(item)}>{drawOpen(item, at)}</Fragment>;
                const { tag, name } = lineOf(item);
                return (
                  <div key={keyOf(item)} className={styles.roll} data-roll="">
                    <button type="button" title="Open" onClick={() => onUnroll(at)}>
                      <KindTag>{tag}</KindTag>
                      <span>{name}</span>
                    </button>
                    <button type="button" className={styles.close} aria-label={`Close ${name}`} title="Close" onClick={() => onCloseBeside(at)}>
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
      <div className={styles.nav}>{nav}</div>
    </div>
  );
}

type Dragged = { which: "main" | "beside"; by: number };

function useSwap(pair: { readonly current: HTMLElement | null }, two: boolean, onSwap: () => void) {
  const [dragged, setDragged] = useState<Dragged>();
  const from = useRef<number>(undefined);
  const headHandlers = (which: Dragged["which"]) => ({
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
      const by = clientX - from.current;
      if (dragged || Math.abs(by) > DRAG_FROM) setDragged({ which, by });
    },
    onPointerUp: ({ clientX }: PointerEvent<HTMLElement>) => {
      if (from.current !== undefined && Math.abs(clientX - from.current) > (pair.current?.clientWidth ?? Infinity) * SWAP_AT) onSwap();
    },
    onLostPointerCapture: () => {
      from.current = undefined;
      setDragged(undefined);
    },
  });
  return { dragged, headHandlers };
}
