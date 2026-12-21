// Which cards the user has seen, in Crew's state on this Mac: for each project, a card's id → the revision
// that was on the screen. A card revised since is unread again.

import type { HostClient } from "pomade-kit/sdk";
import { type RefObject, useEffect } from "react";

import { listCards } from "../core/backend";
import { inBackground } from "../core/log";
import { useSaved } from "../core/useSaved";

type Seen = Record<string, number>;

const seenKey = (projectId: string): string => `seen.${projectId}`;

/** Undefined until it is read, so no row flashes unread. */
export function useSeen(host: HostClient, projectId: string): Seen | undefined {
  const [seen] = useSaved<Seen>(host, seenKey(projectId));
  return seen === null ? {} : seen;
}

/** Keeps the entries of open cards only: the others are no longer waiting for a look. */
async function markSeen(host: HostClient, projectId: string, cardId: string, revision: number): Promise<void> {
  const [seen, { cards }] = await Promise.all([host.state.get<Seen>(seenKey(projectId)), listCards(host, projectId)]);
  if (seen?.[cardId] === revision) return;
  const open = new Set(cards.flatMap((card) => (card.status === "ok" && card.state === "open" ? [card.cardId] : [])));
  if (!open.has(cardId)) return;
  const kept = Object.entries(seen ?? {}).filter(([id]) => open.has(id));
  await host.state.set(seenKey(projectId), { ...Object.fromEntries(kept), [cardId]: revision });
}

/** Marks an open card's revision seen once `shown` is on the screen, not when its tab loads behind another. */
export function useMarkSeen(host: HostClient, projectId: string, shown: RefObject<HTMLElement | null>, card: { cardId: string; revision: number } | undefined): void {
  const cardId = card?.cardId;
  const revision = card?.revision;
  useEffect(() => {
    if (!shown.current || cardId === undefined || revision === undefined) return;
    const observer = new IntersectionObserver((entries) => {
      if (document.visibilityState !== "visible" || !entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      inBackground(markSeen(host, projectId, cardId, revision), "the card was not marked as read");
    });
    observer.observe(shown.current);
    return () => observer.disconnect();
  }, [host, projectId, shown, cardId, revision]);
}
