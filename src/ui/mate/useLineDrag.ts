// A direction dragged by the pointer from one part of the Directions popup to the other. The pointer is taken once it has
// moved, so that a press and a double-click stay the line's own; the list scrolls while the pointer is at its edge.

import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

import type { Direction } from "../../directions/api";
import { type Place, takes } from "./directions";

/** A line moved less than this was pressed, not dragged. */
const DRAG_FROM = 6;
/** This near an edge of the list it scrolls, so many pixels a frame. */
const EDGE = { near: 32, step: 6 };

/** `left`, `top` and `width` are where the line is under the pointer, in the window. */
export type Dragged = { line: Direction; left: number; top: number; width: number; over: Place | undefined };

const partAt = (list: HTMLElement, x: number, y: number, line: Direction): Place | undefined => {
  const isIn = ({ left, right, top, bottom }: DOMRect) => x >= left && x <= right && y >= top && y <= bottom;
  if (!isIn(list.getBoundingClientRect())) return undefined;
  const part = [...list.querySelectorAll<HTMLElement>("[data-place]")].find((each) => isIn(each.getBoundingClientRect()));
  const place = part?.dataset.place as Place | undefined;
  return place && takes(place, line) ? place : undefined;
};

export function useLineDrag(list: RefObject<HTMLElement | null>, onDrop: (line: Direction, to: Place) => void) {
  const [dragged, setDragged] = useState<Dragged>();
  /** Ends the drag that is under way, with nothing moved. */
  const end = useRef<() => void>(undefined);
  useEffect(() => () => end.current?.(), []);

  const onPointerDown = (event: PointerEvent<HTMLElement>, line: Direction) => {
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest("button, textarea")) return;
    end.current?.();
    const { pointerId, clientX, clientY } = event;
    const from = event.currentTarget.getBoundingClientRect();
    const heard = new AbortController();
    let at = { x: clientX, y: clientY };
    let moves = false;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      heard.abort();
      end.current = undefined;
      setDragged(undefined);
    };
    end.current = stop;
    const show = () => {
      if (list.current) setDragged({ line, left: from.left + at.x - clientX, top: from.top + at.y - clientY, width: from.width, over: partAt(list.current, at.x, at.y, line) });
    };
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      const box = list.current;
      if (!box) return;
      const { top, bottom } = box.getBoundingClientRect();
      const by = at.y < top + EDGE.near ? -EDGE.step : at.y > bottom - EDGE.near ? EDGE.step : 0;
      const before = box.scrollTop;
      box.scrollTop += by;
      if (box.scrollTop !== before) show();
    };
    const on = (type: "pointermove" | "pointerup" | "pointercancel" | "lostpointercapture", does: (event: globalThis.PointerEvent) => void) =>
      window.addEventListener(type, (each) => each.pointerId === pointerId && does(each), { signal: heard.signal });
    on("pointermove", ({ clientX: x, clientY: y, buttons }) => {
      // Its end was not told: it came over what Pomade draws.
      if ((buttons & 1) === 0) return stop();
      at = { x, y };
      if (!moves) {
        if (Math.hypot(x - clientX, y - clientY) <= DRAG_FROM) return;
        moves = true;
        // The list keeps the pointer: the line itself may be drawn anew meanwhile.
        list.current?.setPointerCapture(pointerId);
        getSelection()?.removeAllRanges();
        frame = requestAnimationFrame(scroll);
      }
      show();
    });
    on("pointerup", ({ clientX: x, clientY: y }) => {
      const to = moves && list.current ? partAt(list.current, x, y, line) : undefined;
      stop();
      if (to) onDrop(line, to);
    });
    on("pointercancel", stop);
    on("lostpointercapture", stop);
    window.addEventListener("blur", stop, { signal: heard.signal });
    window.addEventListener(
      "keydown",
      (each) => {
        if (each.key !== "Escape" || !moves) return;
        // Esc ends the drag, and closes no popup.
        each.preventDefault();
        each.stopImmediatePropagation();
        stop();
      },
      { capture: true, signal: heard.signal },
    );
  };
  return { dragged, onPointerDown };
}
