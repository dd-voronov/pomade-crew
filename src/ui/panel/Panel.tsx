// Crew's side panel: the active project's cards. Pomade loads it hidden at launch, so it also keeps the badge
// on the strip icon.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, useCallback, useEffect, useMemo, useState } from "react";

import type { CardRow, CardsChanged } from "../../cards/api";
import { withoutCodeMarks } from "../../cards/codeMarks";
import { CardList, type ListedCard } from "../cards/CardList";
import { useSeen } from "../cards/seen";
import { useWriters, writerKey } from "../cards/useWriters";
import { listCards, useLoaded } from "../core/backend";
import { IconButton } from "../core/Button";
import { GearIcon } from "../core/icons";
import { useAnnounceFocus } from "../core/frameFocus";
import { inBackground } from "../core/log";
import { useOpenCard } from "../core/openTabs";
import { cardRoute } from "../../cards/cardRoute";
import { SETTINGS_TAB } from "../core/routes";
import { useActiveProject } from "../core/useActiveProject";
import { useNow } from "../core/useNow";
import { ProjectCutOff } from "./ProjectCutOff";

type OkRow = Extract<CardRow, { status: "ok" }>;

const isOk = (row: CardRow): row is OkRow => row.status === "ok";
const NONE: CardRow[] = [];

export function Panel({ host }: { host: HostClient }): ReactElement {
  const { id: projectId } = useActiveProject(host);
  useAnnounceFocus();
  const load = useCallback(() => listCards(host, projectId), [host, projectId]);
  // A file in a folder that names no owner is in every project's list.
  const concerns = useCallback(({ cards }: CardsChanged) => cards.some(({ owner }) => owner === null || (owner.kind === "workspace" ? "__workspace__" : owner.id) === projectId), [projectId]);
  const { loaded } = useLoaded(host, load, concerns);
  const cards = loaded.status === "ready" ? loaded.value.cards : NONE;
  const [answeredShown, setAnsweredShown] = useState(false);

  const { open, answered } = useMemo(() => {
    const ok = cards.filter(isOk);
    return {
      // In the backend's order: by importance while the crew works in its own sessions, else the newest first.
      open: [...ok.filter(({ state }) => state === "open"), ...cards.filter((row) => !isOk(row))],
      answered: ok.filter(({ state }) => state !== "open").sort((a, b) => (b.closedAt ?? b.revisedAt) - (a.closedAt ?? a.revisedAt)),
    };
  }, [cards]);
  const writers = useWriters(
    host,
    projectId,
    useMemo(() => [...open.filter(isOk), ...(answeredShown ? answered : [])], [open, answered, answeredShown]),
  );
  const seen = useSeen(host, projectId);
  const listed = (row: CardRow): ListedCard =>
    isOk(row)
      ? {
          path: row.path,
          cardId: row.cardId,
          status: "ok",
          kind: row.kind,
          title: withoutCodeMarks(row.title),
          by: writers.get(writerKey(row)),
          at: row.closedAt ?? row.revisedAt,
          unread: row.state === "open" && seen !== undefined && seen[row.cardId] !== row.revision,
          withdrawn: row.state === "withdrawn",
          byCrew: row.own?.byCrew,
          news: row.own?.news,
        }
      : { path: row.path, cardId: row.cardId, status: row.status };

  const count = loaded.status === "ready" ? open.length : undefined;
  useEffect(() => {
    // Until the list is read the badge would be another project's.
    inBackground(host.strip.setBadge({ icon: "crew", count: count ?? 0, urgent: true }), "the badge was not set");
  }, [host, count]);

  const openTab = (tab: { route: string }) => inBackground(host.tabs.openApp({ ...tab, projectId }), "the tab did not open");
  return (
    <CardList
      open={open.map(listed)}
      answered={answered.map(listed)}
      answeredShown={answeredShown}
      onAnsweredShown={setAnsweredShown}
      openCardId={useOpenCard(projectId)}
      message={loaded.status === "silent" ? "Crew’s background part does not answer. Asking again…" : count === 0 ? "No cards are waiting on you." : undefined}
      now={useNow()}
      onOpen={(cardId) => openTab({ route: cardRoute(cardId) })}
      above={loaded.status === "ready" && loaded.value.own && <ProjectCutOff host={host} projectId={projectId} />}
      tools={
        <IconButton label="Crew settings" onPress={() => openTab(SETTINGS_TAB)}>
          <GearIcon />
        </IconButton>
      }
    />
  );
}
