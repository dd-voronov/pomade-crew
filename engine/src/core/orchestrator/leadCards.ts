import { cardAnswerLines } from "@shared/cardAnswerLines";
import type { Card, CardAction } from "@shared/cards";
import { mergeActionsOf } from "@shared/mergeHeld";
import { plainWords } from "../axi/captainCommands";
import { LEAD_TOOLS } from "../axi/leadTools";
import type { TaskRecord } from "../storage/taskRecords";
import { crewmateTabLine } from "./captainWakes";
import { RAISED_NOTE } from "./cardRelease";
import { isLead, leadOf } from "./chain";
import type { CrewCore } from "./crewCore";
import type { LeadFacts } from "./leadWakes";
import type { TypedWake, WakeBody } from "./wakes";

/** How long a question waits for a team lead that could answer it, before the captain sees it. */
export const LEAD_ANSWER_MS = 30 * 60_000;

/** Buttons that only the captain presses: each runs something in the app, or is a yes of theirs. */
const isPlainChoice = (action: CardAction): boolean =>
  !action.effect &&
  !action.care &&
  !action.critique &&
  !action.passes &&
  !action.sendDraft &&
  !action.until;

/** The card as its crewmate wrote it, without the facts the host adds for the captain. */
const textOf = (card: Card): string => plainWords(card.body.split('<div class="inf-facts"')[0] ?? "");

/**
 * The cards of a team lead's crew (`CardRelease.release` holds them back):
 * the lead hears of each once for every version of it, answers it, or
 * passes it on to the captain with a note of its own. What the captain or
 * the first mate says to one of the crew reaches the lead here too.
 */
export class LeadCards {
  constructor(private readonly core: CrewCore) {}

  /** What the lead hears of a card held for it; `asked` when it tried to merge while the crewmate was at work. */
  told(card: Card, record: TaskRecord, asked: boolean): TypedWake {
    const task = { id: record.id, key: record.key || record.id, title: record.title };
    if (mergeActionsOf(card).length > 0) {
      const at = this.core.now();
      return {
        facts: {
          kind: "crew-merge-ready",
          task,
          title: card.title,
          text: textOf(card),
          branch: record.branch ?? "",
          ...(asked ? { asked: at } : {}),
        },
        once: `crew-merge:${card.id}:${card.offerId ?? ""}${asked ? `:${at}` : ""}`,
      };
    }
    return {
      facts: {
        kind: "crew-card",
        task,
        card: card.id,
        title: card.title,
        text: textOf(card),
        choices: card.actions.filter(isPlainChoice).map(({ id, label }) => ({ id, label })),
      },
      once: `crew-card:${card.id}:${card.offerId ?? ""}`,
    };
  }

  /** The card a lead names, when it is held for this lead; else why not. */
  private held(leadId: string, ref: string): { card: Card; record: TaskRecord } | { refused: string } {
    const { cards, options } = this.core;
    const id = ref.trim();
    const card = cards.get(id);
    const record = card?.taskId ? options.tasks.get(card.taskId) : undefined;
    // i18n-exempt: served to a team lead's model
    if (!card || !record || leadOf(options.tasks, record.id)?.id !== leadId)
      return { refused: `"${ref}" is no open card of your crew.` };
    if (mergeActionsOf(card).length > 0)
      return {
        refused: `It is the merge card of ${record.key || record.id}, and that merge is yours to decide: ${LEAD_TOOLS.merge} takes the change into your branch, ${LEAD_TOOLS.write} says what to change first.`,
      };
    if (!cards.isHeldForLead(id))
      return {
        refused:
          card.awaiting === "close-out" && card.sentBackAt === undefined
            ? "Its crewmate is still writing it. You hear of it when it is ready."
            : "It is before the captain, and only they answer it. You hear their answer.",
      };
    return { card, record };
  }

  async answer(lead: TaskRecord, input: { card: string; choice?: string; words?: string }): Promise<string> {
    // i18n-exempt: served to a team lead's model
    const nothing = (why: string): string => `Nothing was answered. ${why}`;
    const found = this.held(lead.id, input.card);
    if ("refused" in found) return nothing(found.refused);
    const { card, record } = found;
    const words = input.words?.trim() ?? "";
    const named = input.choice?.trim();
    const choice = named === undefined ? undefined : card.actions.find(({ id }) => id === named);
    if (named !== undefined && !(choice && isPlainChoice(choice))) {
      const ids = card.actions.filter(isPlainChoice).map(({ id }) => id);
      return nothing(
        `"${named}" is no choice of this card that you can take. ${ids.length > 0 ? `Its choices: ${ids.join(", ")}.` : "It has none: answer in words."}`,
      );
    }
    if (!choice && !words) return nothing("Name a choice, or write words, or both.");
    // i18n-exempt: served to a crewmate's model
    const text = [
      `Your team lead answers your card "${card.title}" (${card.id})${choice ? `: it chose "${choice.label}" (${choice.id}).` : "."}`,
      ...(words ? [words] : []),
      "The card is closed. This is your lead's word, not the captain's.",
    ].join("\n\n");
    // A reviewer's finding is answered to the one whose work it reads.
    const reader = card.reviewTaskId && record.parentId ? this.core.options.tasks.get(record.parentId) : undefined;
    await this.core.steer.steerCrewmate((reader ?? record).id, text, "firstmate", {
      via: "card",
      cardId: card.id,
      behind: true,
      lead: true,
    });
    if (this.core.cards.isHeldForLead(card.id))
      this.core.cards.resolve(card, choice?.id ?? "answered", choice?.id ?? "answered", undefined, "firstmate", { source: "host" });
    // i18n-exempt: served to a team lead's model
    return `Answered. ${record.key || record.id} goes on with it, and the card is closed.`;
  }

  raise(lead: TaskRecord, input: { card: string; note: string }): string {
    // i18n-exempt: served to a team lead's model
    const nothing = (why: string): string => `Nothing was passed on. ${why}`;
    const found = this.held(lead.id, input.card);
    if ("refused" in found) return nothing(found.refused);
    const note = input.note.trim();
    if (!note) return nothing("Say in note what the captain should know to decide.");
    this.show(found.card, found.record, lead, note);
    // i18n-exempt: served to a team lead's model
    return `The captain has the card now, with your note. Their answer goes to ${found.record.key || found.record.id}, and you hear it. Go on with what doesn't wait for it, or end your turn.`;
  }

  /** Puts a held card before the captain, for as long as it lives. */
  private show(card: Card, record: TaskRecord, lead: TaskRecord, note: string | undefined): void {
    const { tasks } = this.core.options;
    // Before the line and the stage: a quit between them leaves the card on its way to the captain.
    tasks.note(record.id, note === undefined ? "its team lead didn't answer: its card went to the captain" : "its team lead passed its card on to the captain", {
      news: false,
      actor: note === undefined ? "host" : "firstmate",
      data: { lead: lead.id, card: card.id, [RAISED_NOTE]: card.lifecycleId ?? card.id },
      about: [lead.id],
    });
    // i18n-exempt: stands on the card's thread beside what the agents write there, in their language
    this.core.cards.addMessage(
      card.id,
      "crewmate",
      note === undefined ? "Its team lead hasn't answered this." : `From the team lead: ${note}`,
      undefined,
      undefined,
      undefined,
      false,
      { contributor: { actor: "crewmate", taskId: lead.id, label: `the team lead on ${lead.key || lead.id}` } },
    );
    this.core.cards.releaseHeld(card.id);
  }

  /**
   * No card stays behind a lead that can't answer. One whose lead is gone
   * goes where it would without a lead. A question that has waited its time
   * for a lead that could answer goes to the captain, and so does a note the
   * lead was never served. A merge into a lead's branch is never the
   * captain's; the ladder nudges the lead about it.
   */
  sweep(now: number): void {
    const { cards, facts, options } = this.core;
    for (const card of cards.heldForLeads()) {
      const record = card.taskId ? options.tasks.get(card.taskId) : undefined;
      if (!record) continue;
      const lead = leadOf(options.tasks, record.id);
      if (!lead) {
        cards.releaseHeld(card.id);
        continue;
      }
      if (mergeActionsOf(card).length > 0 || now - cards.offeredAt(card) < LEAD_ANSWER_MS) continue;
      if (this.core.tasks.get(lead.id)?.turn.busy || facts.ownerHold(lead.id)) continue;
      // Its cost card is with the captain already, and what it holds goes on with their answer.
      if (this.core.costLimits.heldBy(lead.id)) continue;
      if (card.actions.length === 0 && !options.inbox.holdsUndelivered(lead.id, record.id)) continue;
      this.show(card, record, lead, undefined);
    }
  }

  /** The captain's or the first mate's message to a crewmate was accepted: its lead hears the same words. */
  heard(taskId: string, body: WakeBody, actor: "firstmate" | "captain"): void {
    if (!leadOf(this.core.options.tasks, taskId)) return;
    const crewmate = this.nameOf(taskId);
    const facts = actor === "captain" ? captainSaid(body, crewmate) : firstmateSaid(body, crewmate);
    if (facts) this.core.hooks().notifyOp({ facts }, "agent", taskId);
  }

  /** The captain's word sends a team lead on from the backlog, with the crew that went there with it. */
  leavesBacklog(taskId: string): void {
    const record = this.core.options.tasks.get(taskId);
    if (record && isLead(record) && record.backlogSince != null)
      this.core.hostOps.startFromBacklog(record, "captain");
  }

  /** The captain stopped a crewmate: in this turn, or, `held`, until they let it go on. */
  stopped(taskId: string, held?: "paused" | "stopped"): void {
    if (!leadOf(this.core.options.tasks, taskId)) return;
    this.core
      .hooks()
      .notifyOp(
        { facts: { kind: "owner-stopped", crewmate: this.nameOf(taskId), ...(held ? { held } : {}) } },
        "agent",
        taskId,
      );
  }

  private nameOf(taskId: string): string {
    const record = this.core.options.tasks.get(taskId);
    return this.core.tasks.get(taskId)?.crewmate ?? record?.assignee ?? "the crewmate";
  }
}

function firstmateSaid(body: WakeBody, crewmate: string): LeadFacts | undefined {
  return typeof body === "string" ? { kind: "first-mate-wrote", crewmate, text: body } : undefined;
}

/** What the captain said in a message on a crewmate's lane; undefined for a press that says nothing. */
function captainSaid(body: WakeBody, crewmate: string): LeadFacts | undefined {
  if (typeof body === "string") return { kind: "owner-wrote", crewmate, text: body };
  const { facts } = body;
  switch (facts.kind) {
    case "crewmate-tab-line":
      return { kind: "owner-wrote", crewmate, text: crewmateTabLine(facts) };
    case "thread-reply":
      return {
        kind: "owner-wrote",
        crewmate,
        card: facts.card.title,
        text: [crewmateTabLine(facts), ...cardAnswerLines(facts.answers ?? [])].filter(Boolean).join("\n"),
      };
    case "card-choice":
      return {
        kind: "owner-wrote",
        crewmate,
        card: facts.card.title,
        chose: facts.choice.label,
        text: cardAnswerLines(facts.choice.answers ?? []).join("\n"),
      };
    case "review-handoff":
      return { kind: "owner-wrote", crewmate, text: facts.excerpt };
    default:
      return undefined;
  }
}
