import type { HostClient, ProjectRef } from "pomade-kit/sdk";
import { type ReactElement, useCallback, useRef } from "react";

import type { CardRow, CardsChanged, ReadAnswer } from "../../cards/api";
import { CardView } from "../cards/CardView";
import { useCardWidth } from "../cards/cardWidth";
import { useMarkSeen } from "../cards/seen";
import { listCards, readCard, useLoaded } from "../core/backend";
import { inBackground } from "../core/log";
import { StatePage } from "../core/StatePage";
import { useNow } from "../core/useNow";
import styles from "./CardPage.module.css";

type UnreadableRow = Exclude<CardRow, { status: "ok" }>;
type Shown = Extract<ReadAnswer, { status: "ok" | "missing" }> | UnreadableRow;

/** The card, or the row of its file when Crew cannot read it: the row knows the file's path. */
async function loadCard(host: HostClient, projectId: string, cardId: string): Promise<Shown> {
  const read = await readCard(host, projectId, cardId);
  if (read.status === "ok") return read;
  const { cards } = await listCards(host, projectId);
  return cards.find((row): row is UnreadableRow => row.cardId === cardId && row.status !== "ok") ?? { status: "missing" };
}

/** Where the cards folder is in the workspace. */
const CARDS_FOLDER = "Apps/pomade-crew/cards";

export function CardPage({ host, project, cardId }: { host: HostClient; project: ProjectRef; cardId: string }): ReactElement | null {
  const load = useCallback(() => loadCard(host, project.id, cardId), [host, project.id, cardId]);
  const concerns = useCallback(({ cards }: CardsChanged) => cards.some((changed) => changed.cardId === cardId), [cardId]);
  const loaded = useLoaded(host, load, concerns);
  const [width] = useCardWidth(host);
  const now = useNow();
  const card = loaded.status === "ready" ? loaded.value : undefined;
  const holder = useRef<HTMLDivElement>(null);
  useMarkSeen(host, project.id, holder, card?.status === "ok" && card.saved.state === "open" ? { cardId, revision: card.saved.revision } : undefined);

  if (loaded.status === "silent") return <StatePage tone="warning" title="Crew’s background part does not answer">Asking again…</StatePage>;
  if (!card) return null;
  if (card.status === "missing") return <StatePage title="This card is not here any more">Its file is gone from the cards folder.</StatePage>;
  if (card.status !== "ok") {
    const path = `${CARDS_FOLDER}/${card.path}`;
    return (
      <StatePage
        tone="warning"
        title={card.status === "broken" ? "This card file can’t be read" : "This card was written by a newer Crew"}
        path={path}
        action={{ label: "Show in files", run: () => inBackground(host.files.reveal({ path }), "the file was not shown") }}
      >
        {card.reason.replace(/[^.]$/, "$&.")} The file is left as it is.
      </StatePage>
    );
  }
  return (
    <div ref={holder} className={styles.holder}>
      <CardView saved={card.saved} projectName={project.name} now={now} width={width} />
    </div>
  );
}
