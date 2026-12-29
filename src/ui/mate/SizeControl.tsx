// The size of the crew on the map: a control in a strip of its own under it, and two fingers that pinch.

import { type ReactElement, type RefObject, useEffect, useEffectEvent } from "react";

import type { Size } from "./mapLayout";
import styles from "./SizeControl.module.css";

const NAMES: Readonly<Record<Size, string>> = { full: "Full", small: "Small", icons: "Icons" };
/** How far a pinch goes for one size, and how long it may rest. */
const PINCH = 40;
const PINCH_REST_MS = 200;

export type SizeControlProps = { size: Size; /** It follows the room. */ fitted: boolean; onStep: (by: 1 | -1) => void; onFit: () => void };

export function SizeControl({ size, fitted, onStep, onFit }: SizeControlProps): ReactElement {
  return (
    <div className={styles.size} role="group" aria-label="Size of the crew">
      <button type="button" aria-label="Smaller" title="Smaller (pinch)" disabled={size === "icons"} onClick={() => onStep(-1)}>
        −
      </button>
      <span role="status">{NAMES[size]}</span>
      <button type="button" aria-label="Larger" title="Larger (pinch)" disabled={size === "full"} onClick={() => onStep(1)}>
        +
      </button>
      <button type="button" className={styles.fit} aria-pressed={fitted} title={fitted ? "The size follows the room by itself" : "Let the size follow the room again"} onClick={onFit}>
        Fit
      </button>
    </div>
  );
}

/** A pinch over `box` while `on`. Two fingers that move together scroll, as anywhere. */
export function usePinch(box: RefObject<HTMLElement | null>, on: boolean, onStep: (by: 1 | -1) => void): void {
  const step = useEffectEvent(onStep);
  useEffect(() => {
    const element = box.current;
    if (!element || !on) return;
    let sum = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    // The browser tells a pinch as a wheel with Ctrl.
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      sum += event.deltaY;
      clearTimeout(rest);
      rest = setTimeout(() => (sum = 0), PINCH_REST_MS);
      if (Math.abs(sum) < PINCH) return;
      step(sum > 0 ? -1 : 1);
      sum = 0;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      clearTimeout(rest);
      element.removeEventListener("wheel", wheel);
    };
  }, [box, on]);
}
