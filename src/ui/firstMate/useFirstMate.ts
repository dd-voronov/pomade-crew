// What Crew's backend tells the First Mate's screen, read again at every change, and what is new in it: a card that came
// while the Owner looks, and what happened while they did not.

import { type HostClient, HostError } from "pomade-kit/sdk";
import { useCallback, useEffect, useRef, useState } from "react";

import { type ConversationWhole, FIRST_MATE_CHANGED, type FirstMateAnswer, type RequestWhole } from "../../firstMate/api";
import { type Loaded, useLoaded } from "../core/backend";
import { inBackground } from "../core/log";
import { readConversation, readFirstMate, readRequest, tellLooked } from "./calls";
import { awayWords, keyOf, waitingCards } from "./standing";

const EVENTS = [FIRST_MATE_CHANGED] as const;
const never = (): boolean => false;

/** `none`: the crew works in Pomade's terminals, where there is no First Mate. */
const readOrNone = (host: HostClient): Promise<FirstMateAnswer | "none"> =>
  readFirstMate(host).catch((error: unknown) => {
    if (error instanceof HostError && error.code === "unknown-method") return "none";
    throw error;
  });
export function useFirstMate(host: HostClient): { loaded: Loaded<FirstMateAnswer | "none">; reload: () => void } {
  return useLoaded(host, useCallback(() => readOrNone(host), [host]), never, undefined, EVENTS);
}

/** What the Owner opened, whole; undefined while it is read, `missing` when it is not there any more. */
export type Whole = { kind: "request"; request: RequestWhole | "missing" } | { kind: "conversation"; conversation: ConversationWhole | "missing" };
export function useWhole(host: HostClient, kind: Whole["kind"], id: string): { whole: Whole | undefined; reload: () => void } {
  const load = useCallback(async (): Promise<Whole> => {
    if (kind === "request") {
      const read = await readRequest(host, id);
      return { kind, request: read.status === "ok" ? read.request : "missing" };
    }
    const read = await readConversation(host, id);
    return { kind, conversation: read.status === "ok" ? read.conversation : "missing" };
  }, [host, kind, id]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, EVENTS);
  return { whole: loaded.status === "ready" ? loaded.value : undefined, reload };
}

/** Whether the person can see the screen. */
function useSeen(host: HostClient): boolean {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    let current = true;
    let heard = false;
    const stop = host.onVisibilityChange((visible) => {
      heard = true;
      setSeen(visible);
    });
    inBackground(
      host.info().then(({ visible }) => {
        if (current && !heard && visible !== undefined) setSeen(visible);
      }),
      "whether the First Mate's screen is seen was not asked",
    );
    return () => {
      current = false;
      stop();
    };
  }, [host]);
  return seen;
}

/** Shorter than this the Owner was hardly away, and nothing is told of it. */
const AWAY_MS = 5 * 60_000;

export type News = {
  /** Cards came that were not there before, while the screen is seen. */
  onCards: (keys: string[]) => void;
  /** The Owner is back after a while; `words` is what happened, if anything did. */
  onBack: (words: string | undefined) => void;
};

export function useNews(host: HostClient, data: FirstMateAnswer, reload: () => void, news: News): void {
  const seen = useSeen(host);
  const latest = useRef({ data, news });
  useEffect(() => {
    latest.current = { data, news };
  });
  /** The cards the Owner may have seen; undefined until the first answer is looked at. */
  const known = useRef<ReadonlySet<string>>(undefined);
  const awaySince = useRef<number>(undefined);
  /** The Owner is back: since when they were away, and the answer from before, which says nothing of that time. */
  const back = useRef<{ since: number; before: FirstMateAnswer }>(undefined);

  // The look is told after the answer is read, whose `lookedAt` is the look before.
  useEffect(() => {
    const { data: now, news: told } = latest.current;
    if (!seen) awaySince.current = Date.now();
    else if (awaySince.current === undefined) {
      if (now.lookedAt > 0 && Date.now() - now.lookedAt >= AWAY_MS) told.onBack(awayWords(now.groups, now.lookedAt));
    } else {
      if (Date.now() - awaySince.current >= AWAY_MS) back.current = { since: awaySince.current, before: now };
      reload();
    }
    inBackground(tellLooked(host), "the look at the First Mate's screen was not noted");
  }, [host, seen, reload]);

  useEffect(() => {
    if (!seen || back.current?.before === data) return;
    const keys = waitingCards(data.groups).map(keyOf);
    const before = known.current;
    known.current = new Set(keys);
    const { news: told } = latest.current;
    if (back.current) {
      told.onBack(awayWords(data.groups, back.current.since));
      back.current = undefined;
      return;
    }
    const fresh = before === undefined ? [] : keys.filter((key) => !before.has(key));
    if (fresh.length > 0) told.onCards(fresh);
  }, [data, seen]);
}
