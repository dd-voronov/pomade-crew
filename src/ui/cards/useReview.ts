import type { HostClient } from "pomade-kit/sdk";
import { type RefObject, useCallback, useEffect, useRef } from "react";

import { isSilent, tellReview } from "../core/backend";
import { followFocus, isScreen } from "../core/frameFocus";
import { reviewClock } from "./reviewClock";

const LOOK_MS = 1000;
const ACTS = ["pointermove", "pointerdown", "wheel", "keydown"] as const;

/**
 * Tells Crew's backend how long the card is in front of the Owner, as `reviewClock` counts it; undefined while there is
 * no card. What it gives is for what they do in the card's body, whose events do not reach this page.
 */
export function useReview(host: HostClient, projectId: string, holder: RefObject<HTMLElement | null>, cardId: string | undefined): () => void {
  const toldActed = useRef<() => void>(undefined);
  useEffect(() => {
    if (cardId === undefined) return;
    let view = crypto.randomUUID();
    const counting = reviewClock((span, over) => {
      tellReview(host, { projectId, cardId, view, ...span, over }).catch((error: unknown) => {
        // The backend ends a span it hears no more of where it last heard it.
        if (!isSilent(error)) console.error("Crew: the time on the card was not kept", error);
      });
      if (over) view = crypto.randomUUID();
    });
    const focus = followFocus({ alone: isScreen(host) });
    // A frame behind another tab has no size, and draws nothing.
    const isShown = () => document.visibilityState === "visible" && (holder.current?.clientWidth ?? 0) > 0;
    const look = () => counting.look(Date.now(), { shown: isShown(), focused: focus.has() });
    const acted = () => {
      // The card may have come to the screen since the last look.
      look();
      counting.acted(Date.now());
    };
    toldActed.current = acted;
    const end = () => counting.end(Date.now());
    look();
    const timer = setInterval(look, LOOK_MS);
    for (const act of ACTS) window.addEventListener(act, acted, { passive: true, capture: true });
    document.addEventListener("visibilitychange", look);
    window.addEventListener("pagehide", end);
    return () => {
      clearInterval(timer);
      for (const act of ACTS) window.removeEventListener(act, acted, { capture: true });
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("pagehide", end);
      focus.stop();
      end();
      toldActed.current = undefined;
    };
  }, [host, projectId, cardId, holder]);
  return useCallback(() => toldActed.current?.(), []);
}
