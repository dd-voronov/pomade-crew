// Pomade's popups over this screen: what is open, asked for and followed, and the area they lie in.

import type { PopupRect, PopupsState } from "pomade-kit/protocol";
import { type ErrorCode, type HostClient, HostError } from "pomade-kit/sdk";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { inBackground } from "../core/log";
import { NO_POPUPS } from "./popups";

export type PopupCall = (popups: HostClient["popups"]) => Promise<unknown>;

export type ScreenPopups = {
  state: PopupsState;
  /** Where Crew's own popup is while it shares the area or fills it; while the other covers it, where it was. */
  card: PopupRect | null;
  /** The state at this moment, for what goes on after an answer. */
  now: () => PopupsState;
  /** Asks Pomade; answers why it refused, undefined when it did it. What changed comes by `state`. */
  ask: (call: PopupCall) => Promise<ErrorCode | "failed" | undefined>;
};

type Seen = Pick<ScreenPopups, "state" | "card">;

export function usePopups(host: HostClient, area: RefObject<HTMLElement | null>): ScreenPopups {
  const [seen, setSeen] = useState<Seen>({ state: NO_POPUPS, card: null });
  const latest = useRef(NO_POPUPS);
  useEffect(() => {
    let heard = false;
    let gone = false;
    const take = (state: PopupsState) => {
      heard = true;
      latest.current = state;
      setSeen((old) => ({ state, card: state.expanded === "beside" ? old.card : state.card }));
    };
    const off = host.popups.onChange(take);
    inBackground(
      host.popups.get().then((state) => {
        if (!heard && !gone) take(state);
      }),
      "the open popups were not read",
    );
    return () => {
      gone = true;
      off();
    };
  }, [host]);

  useLayoutEffect(() => {
    const box = area.current;
    if (!box) return;
    let said = "";
    const measure = () => {
      const { top, left, right, bottom, width, height } = box.getBoundingClientRect();
      if (width === 0 || height === 0) return;
      const edges = { top: Math.round(top), left: Math.round(left), right: Math.round(window.innerWidth - right), bottom: Math.round(window.innerHeight - bottom) };
      if (JSON.stringify(edges) === said) return;
      said = JSON.stringify(edges);
      inBackground(host.popups.arrange({ area: edges }), "the popups were not given their area");
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [host, area]);

  const ask = useCallback(
    async (call: PopupCall) => {
      try {
        await call(host.popups);
        return undefined;
      } catch (error) {
        console.error("Crew: Pomade did not change the popups", error);
        return error instanceof HostError ? error.code : ("failed" as const);
      }
    },
    [host],
  );
  return { ...seen, now: useCallback(() => latest.current, []), ask };
}
