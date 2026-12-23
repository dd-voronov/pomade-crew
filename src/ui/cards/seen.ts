// Which cards the user has seen, in Crew's state on this Mac: for each project, a card's id → the revision
// that was on the screen. A card revised since is unread again.

import type { HostClient } from "pomade-kit/sdk";
import { type RefObject, useEffect, useMemo, useState } from "react";

import type { CardRow } from "../../cards/api";
import { listCards } from "../core/backend";
import { isScreen } from "../core/frameFocus";
import { inBackground } from "../core/log";
import { useSaved } from "../core/useSaved";

type Seen = Record<string, number>;

const seenKey = (projectId: string): string => `seen.${projectId}`;

/** Undefined until it is read, so no row flashes unread. */
export function useSeen(host: HostClient, projectId: string): Seen | undefined {
  const [seen] = useSaved<Seen>(host, seenKey(projectId));
  return seen === null ? {} : seen;
}

/** Told in this frame when it marks a card: Pomade tells the other frames alone. */
const markedHere = new Set<(key: string, seen: Seen) => void>();

/** The same for several projects at once: a project's id → what was seen of it, with no entry until that is read. */
export function useSeenIn(host: HostClient, projectIds: readonly string[]): ReadonlyMap<string, Seen> {
  const [seen, setSeen] = useState<ReadonlyMap<string, Seen>>(new Map());
  const joined = projectIds.join("\n");
  const keys = useMemo(() => new Map(joined.split("\n").map((id) => [seenKey(id), id])), [joined]);
  useEffect(() => {
    let current = true;
    const heard = new Set<string>();
    const put = (key: string, value: Seen) => {
      const id = keys.get(key);
      if (id !== undefined) setSeen((old) => new Map(old).set(id, value));
    };
    const change = (key: string, value: unknown) => {
      heard.add(key);
      put(key, (value ?? {}) as Seen);
    };
    const stop = host.state.onChange(change);
    markedHere.add(change);
    for (const key of keys.keys()) {
      const first = (value: Seen | null) => {
        // A change heard before the first read answers is newer than that answer.
        if (current && !heard.has(key)) put(key, value ?? {});
      };
      host.state.get<Seen>(key).then(first, () => first(null));
    }
    return () => {
      current = false;
      stop();
      markedHere.delete(change);
    };
  }, [host, keys]);
  return seen;
}

/**
 * What is seen once this card's revision is; undefined for a card that does not wait. An entry goes with its card's close: it no longer waits for a look. That of a card which is not in the list stays: it
 * is of the crew's other way of working, which shows it again as it was.
 */
export function seenWith(seen: Seen, cards: readonly CardRow[], cardId: string, revision: number): Seen | undefined {
  const stateOf = new Map(cards.flatMap((card) => (card.status === "ok" ? [[card.cardId, card.state]] : [])));
  if (stateOf.get(cardId) !== "open") return undefined;
  const kept = Object.entries(seen).filter(([id]) => (stateOf.get(id) ?? "open") === "open");
  return { ...Object.fromEntries(kept), [cardId]: revision };
}

async function markSeen(host: HostClient, projectId: string, cardId: string, revision: number): Promise<void> {
  const [seen, { cards }] = await Promise.all([host.state.get<Seen>(seenKey(projectId)), listCards(host, projectId)]);
  if (seen?.[cardId] === revision) return;
  const next = seenWith(seen ?? {}, cards, cardId, revision);
  if (!next) return;
  await host.state.set(seenKey(projectId), next);
  for (const tell of markedHere) tell(seenKey(projectId), next);
}

/** Marks an open card's revision seen once `shown` is on the screen, not while its frame is behind another. */
export function useMarkSeen(host: HostClient, projectId: string, shown: RefObject<HTMLElement | null>, card: { cardId: string; revision: number } | undefined): void {
  const cardId = card?.cardId;
  const revision = card?.revision;
  useEffect(() => {
    if (!shown.current || cardId === undefined || revision === undefined) return;
    const mark = () => inBackground(markSeen(host, projectId, cardId, revision), "the card was not marked as read");
    const observer = new IntersectionObserver((entries) => {
      if (document.visibilityState !== "visible" || !entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      if (isScreen(host) && !document.hasFocus()) window.addEventListener("focus", mark, { once: true });
      else mark();
    });
    observer.observe(shown.current);
    return () => {
      observer.disconnect();
      window.removeEventListener("focus", mark);
    };
  }, [host, projectId, shown, cardId, revision]);
}
