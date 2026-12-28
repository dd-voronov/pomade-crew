import { cardEmitter } from "@core/orchestrator/cardIds";
import { standingAuthorization } from "@core/orchestrator/mergeAuthorization";
import { CardStore } from "@core/storage/cardStore";
import type { AppDatabase } from "@core/storage/db";
import { FIRSTMATE_RECIPIENT, InboxStore } from "@core/storage/inboxStore";
import type { TaskRecord } from "@core/storage/taskRecords";
import type { Card, CardAsked } from "@shared/cards";
import { mergeEffectOf } from "@shared/cards";
import type { EngineCards, EngineClosedCard } from "../../../src/engine/contract";

/** The states of a check that has not ended. */
const RUNNING = "pending";
/** What the core notes on a request card its captain answered by giving the page back (`CardBrowserClicks`). */
const PAGE_RETURNED = "browser-returned";

/** What the core has of its cards that are off the stage, which none of its requests lists, and of each card's task. */
export function closedCards(
  db: AppDatabase,
  taskOf: (taskId: string) => TaskRecord | undefined,
  /** Where its work came from: the core adds it to the cards on the stage alone. */
  askedAbout: (card: Card) => CardAsked | undefined,
  /** Whether a team lead stands above its task: what the lead settled by itself the Owner never had. */
  isUnderLead: (taskId: string) => boolean,
): Omit<EngineCards, "sent"> {
  const cards = new CardStore(db);
  const inbox = new InboxStore(db);

  /** Whether the choice has not reached the turn of the one who asked. */
  const isUnheard = (card: Card): boolean => {
    const fromCrewmate = card.taskId && cardEmitter(card.id, card.taskId) === "crewmate";
    return inbox.holdsUndeliveredChoice(
      fromCrewmate ? (card.taskId as string) : FIRSTMATE_RECIPIENT,
      card.id,
    );
  };

  /** What became of the merge the captain chose on this card, while its task has no newer one. */
  const mergeOf = (card: Card, chosen: string | undefined): EngineClosedCard["merge"] => {
    if (!card.taskId || !card.actions.some((each) => each.id === chosen && mergeEffectOf(each)))
      return undefined;
    const task = taskOf(card.taskId);
    if (!task || cards.newestForTask(card.taskId)?.id !== card.id) return undefined;
    const { delivery, pendingSettle } = task;
    const approval = standingAuthorization(delivery);
    const checks = (delivery?.checks?.items ?? [])
      .filter(({ state }) => state === RUNNING)
      .map(({ name }) => name);
    if (approval?.card.id === card.id)
      return { is: "waiting", ...(approval.waiting ? { on: approval.waiting.on } : {}), checks };
    if (pendingSettle) return { is: "waiting", on: "turn", checks };
    return delivery?.mergedSha ? { is: "merged", sha: delivery.mergedSha } : undefined;
  };

  const isLeadsOwn = (card: Card): boolean =>
    card.author === "crewmate" &&
    card.taskId !== undefined &&
    card.lifecycleId !== undefined &&
    isUnderLead(card.taskId) &&
    cards.lastAvailableOffer(card.id, card.lifecycleId) === undefined;

  /** The newest closed cards that the Owner had. */
  const newestClosed = (limit: number): { id: string; at: number; card: Card }[] => {
    const page = db.prepare(
      "SELECT id, resolved_at AS at FROM cards WHERE resolved_at IS NOT NULL AND ended_json IS NULL ORDER BY resolved_at DESC, id LIMIT ? OFFSET ?",
    );
    const found: { id: string; at: number; card: Card }[] = [];
    for (let from = 0; found.length < limit; from += limit) {
      const rows = page.all(limit, from) as { id: string; at: number }[];
      for (const row of rows) {
        const card = cards.get(row.id);
        if (card && !isLeadsOwn(card)) found.push({ ...row, card });
      }
      if (rows.length < limit) break;
    }
    return found.slice(0, limit);
  };

  return {
    taskOf: (id) => {
      const task = taskOf(id);
      return (
        task && {
          key: task.key,
          title: task.title,
          ...(task.repoId ? { project: task.repoId } : {}),
          closed: task.status === "done" || task.status === "dropped",
          works: task.activity === "starting" || task.activity === "running",
        }
      );
    },
    closed: (limit) =>
      newestClosed(limit).map(({ id, at, card }): EngineClosedCard => {
        const chosen = cards.chosenAction(id);
        const merge = mergeOf(card, chosen);
        return {
          id,
          at,
          unheard: isUnheard(card),
          ...(chosen === PAGE_RETURNED ? { pageReturned: true as const } : {}),
          ...(merge ? { merge } : {}),
        };
      }),
    whole: (id) => {
      const card = cards.get(id);
      const past = card && cards.past(id);
      if (!past) return undefined;
      const asked = askedAbout(card);
      return { card: { ...card, ...(asked ? { asked } : {}) }, past };
    },
  };
}
