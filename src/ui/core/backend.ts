// Asking Crew's backend for cards, through Pomade. The backend starts beside the frames, so the first asks
// may find nobody: they are asked again until it answers.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { type CardList, type CardsChanged, CARD_METHODS, CARDS_CHANGED, type ReadAnswer } from "../../cards/api";
import { APP_ID } from "../../app";

/** `silent`: the backend has not answered for a while; asking goes on. */
export type Loaded<T> = { status: "loading" | "silent" } | { status: "ready"; value: T };

const ASK_AGAIN_MS = 1000;
const SILENT_AFTER = 5;

export const listCards = (host: HostClient, projectId: string): Promise<CardList> => host.apps.call(APP_ID, CARD_METHODS.list, { projectId }) as Promise<CardList>;

export const readCard = (host: HostClient, projectId: string, cardId: string): Promise<ReadAnswer> =>
  host.apps.call<JsonValue>(APP_ID, CARD_METHODS.read, { projectId, cardId }) as Promise<ReadAnswer>;

/**
 * What `load` answers, read again after each change of cards `concerns` picks. Another `load` starts from
 * nothing, and an answer that comes after it is dropped. A read that fails keeps what was shown.
 */
export function useLoaded<T>(host: HostClient, load: () => Promise<T>, concerns: (change: CardsChanged) => boolean): Loaded<T> {
  const [state, setState] = useState<{ load: () => Promise<T>; loaded: Loaded<T> }>();
  useEffect(() => {
    let current = true;
    let asking = false;
    let stale = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const ask = () => {
      clearTimeout(timer);
      if (asking) {
        stale = true;
        return;
      }
      asking = true;
      stale = false;
      load()
        .then(
          (value) => {
            failures = 0;
            if (current) setState({ load, loaded: { status: "ready", value } });
          },
          (error: unknown) => {
            if (!current) return;
            failures += 1;
            if (!(error instanceof HostError && (error.code === "app-absent" || error.code === "app-not-responding"))) console.error("Crew: the cards could not be read", error);
            if (failures >= SILENT_AFTER) setState((old) => (old?.load === load && old.loaded.status === "ready" ? old : { load, loaded: { status: "silent" } }));
            timer = setTimeout(ask, ASK_AGAIN_MS);
          },
        )
        .finally(() => {
          asking = false;
          if (current && stale) ask();
        });
    };

    const subscription = host.events.subscribe(`${APP_ID}:${CARDS_CHANGED}`, (payload) => {
      if (current && concerns(payload as CardsChanged)) ask();
    });
    // The first read starts once changes are heard, so none falls between the two.
    subscription.then(ask, (error: unknown) => {
      console.error("Crew: changes of cards are not heard", error);
      ask();
    });
    return () => {
      current = false;
      clearTimeout(timer);
      subscription.then((heard) => heard.close()).catch(() => undefined);
    };
  }, [host, load, concerns]);
  return state?.load === load ? state.loaded : { status: "loading" };
}
