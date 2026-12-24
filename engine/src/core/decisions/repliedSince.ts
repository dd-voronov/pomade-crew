import { cardWords } from "@shared/cardWords";
import type { DecisionState } from "@shared/decisions";
import type { KnowledgeDirectionRow } from "@shared/knowledge";
import type { CardStore } from "../storage/cardStore";
import { FIRSTMATE_RECIPIENT, type InboxRow, type InboxStore } from "../storage/inboxStore";
import type { TaskService } from "../tasks/taskService";
import type { CorrectionSource } from "./correctionTypes";

/** How much of what the first mate did one reply check carries; the captain's own reply is never shortened for it. */
const DID_CHARS = 2_000;

/** What the first mate made of a reply by the time it is checked. */
export type RepliedSince =
  /** Its turn on the reply has not ended, so nothing can be told yet. */
  | { state: "waiting" }
  /** It saved a direction from this very reply, heard or on its own judgment: nothing is left to ask about. */
  | { state: "kept" }
  /** Its line and the cards it showed, or nothing. */
  | { state: "answered"; did?: string };

/** The card a captain's wake to the first mate is about, wrapped with copies of its pictures or not. */
function aboutCard(row: InboxRow): string | undefined {
  type Facts = { card?: { id?: unknown }; guidance?: Facts };
  const facts = row.facts as Facts | undefined;
  const id = facts?.card?.id ?? facts?.guidance?.card?.id;
  return typeof id === "string" ? id : undefined;
}

/**
 * Reads what became of a captain's reply from the records its turn left:
 * the message's own open turn or the card's wake still on the lane, the
 * directions heard from it, and the cards shown for it. No model is asked.
 */
export function repliedSince(
  uses: {
    inbox: Pick<InboxStore, "allFor" | "inFlight">;
    cards: Pick<CardStore, "get">;
    capture: Pick<TaskService["capture"], "getAsk" | "listOpenAsks" | "askReply">;
    directions: () => readonly KnowledgeDirectionRow[];
  },
  source: CorrectionSource,
): RepliedSince {
  if (source.kind === "crewmate-tab") return { state: "answered" };
  const savedFrom = (heard: (row: KnowledgeDirectionRow) => boolean) =>
    uses.directions().some((row) => row.updatedAt >= source.at && heard(row));
  if (source.kind === "card") {
    const lane = [
      ...uses.inbox.allFor(FIRSTMATE_RECIPIENT),
      ...uses.inbox.inFlight(FIRSTMATE_RECIPIENT),
    ];
    if (lane.some((row) => aboutCard(row) === source.cardId)) return { state: "waiting" };
    return savedFrom((row) => row.heard?.from === "card" && row.heard.card === source.cardId)
      ? { state: "kept" }
      : { state: "answered" };
  }
  const askId = source.askId ?? "";
  if (uses.capture.listOpenAsks().some((ask) => ask.id === askId)) return { state: "waiting" };
  const entries = (uses.capture.getAsk(askId)?.deliveryFacts.entries ?? []).filter(
    (entry) => entry.outcome === "action",
  );
  if (
    entries.some((entry) => entry.tool === "app_change") &&
    savedFrom((row) => (row.heard?.from ?? "turn") === "turn")
  )
    return { state: "kept" };
  const shown = [
    ...new Set(entries.flatMap((entry) => (entry.kind === "card" && entry.ref ? [entry.ref] : []))),
  ].flatMap((id) => {
    const card = uses.cards.get(id);
    return card ? [`${card.title}\n${cardWords(card.body ?? "")}`] : [];
  });
  const did = [uses.capture.askReply(askId), ...shown].filter(Boolean).join("\n\n");
  return { state: "answered", ...(did ? { did: did.slice(0, DID_CHARS) } : {}) };
}

/** The question's facts with what the first mate did about the reply. */
export function withDone(state: DecisionState, did: string | undefined): DecisionState {
  return did ? { ...state, facts: { ...state.facts, first_mate_did: did } } : state;
}
