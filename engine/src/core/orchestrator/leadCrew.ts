import { STARTED_BY_LEAD } from "@shared/leadStart";
import { mergeActionsOf } from "@shared/mergeHeld";
import { isAnswerKind } from "@shared/routingPolicy";
import { LEAD_TOOLS } from "../axi/leadTools";
import { NOTHING_SPAWNED } from "../pi/crewTools";
import type { LeadCrewmateInput, LeadTools } from "../session/tools";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskGraphRefusal } from "../tasks/taskGraph";
import { TaskService } from "../tasks/taskService";
import { documentsUnsaid } from "./briefDocuments";
import { allUnder, crewOf, isLead, leadOf } from "./chain";
import type { CrewCore } from "./crewCore";
import type { TaskRuntime } from "./crewRuntime";
import { withoutForeign } from "./leadWords";
import { openCurrentMerge } from "./settleRefusals";
import { describeStatus } from "./settleService";
import { deliverableOf } from "./workShape";

const nameOf = (record: Pick<TaskRecord, "key" | "id" | "title">): string =>
  `${record.key || record.id} "${record.title}"`;

/** What every answer about a crewmate that works ends with: no tool of a lead's waits for one. */
// i18n-exempt: served to a team lead's model
const WOKEN = "End your turn when you have nothing else to do; you are woken when it reports.";

/**
 * What a team lead does with its crew (`src/core/pi/leadTools.ts`). Each call
 * goes to the owner that serves the first mate the same, and each that names
 * a task first proves it is of this lead's crew (`mine`). The record keeps a
 * lead's acts as the first mate's, which is how the idle ladder and the sort
 * read "the agent above it has acted"; the task's timeline says who it was.
 * Nothing a lead writes carries the captain's words, and nothing here waits
 * for a crewmate.
 */
export class LeadCrew {
  constructor(private readonly core: CrewCore) {}

  /** The tools of the lead that runs `task`. */
  toolsFor(task: TaskRuntime): LeadTools {
    return {
      start: (input) => this.start(task.id, input),
      write: (input) => this.write(task.id, input),
      stop: (input) => this.stop(task.id, input),
      close: (input) => this.close(task.id, input),
      merge: (input) => this.merge(task.id, input),
      answerCard: (input) => this.core.leadCards.answer(this.lead(task.id), input),
      raiseCard: (input) => this.core.leadCards.raise(this.lead(task.id), input),
      crew: () => this.crew(task.id),
      tellFirstmate: (input) => this.tellFirstmate(task, input),
      showTestCard: (input) => this.core.leadEnd.showTest(task, input),
      finish: (input) => this.core.leadEnd.finish(task, input),
    };
  }

  /** The task a lead names, when it is of its own crew; throws in plain words for any other. */
  private mine(leadId: string, ref: string): TaskRecord {
    const record = this.core.options.tasks.resolve(ref.trim());
    if (!record || leadOf(this.core.options.tasks, record.id)?.id !== leadId)
      // i18n-exempt: served to a team lead's model
      throw new Error(
        `Nothing was done. "${ref}" is no task of your crew; ${LEAD_TOOLS.crew} lists them.`,
      );
    return record;
  }

  /** Follow-ups its crew or the lead itself filed, and nobody started: the lead's to judge while it leads. */
  private filings(leadId: string): { record: TaskRecord; from: TaskRecord }[] {
    const { tasks } = this.core.options;
    return tasks.listOpen().flatMap((record) => {
      if (record.startedAt != null) return [];
      const from = tasks.crewFilingOrigin(record.id);
      const isMine = from && (from.id === leadId || leadOf(tasks, from.id)?.id === leadId);
      return isMine ? [{ record, from }] : [];
    });
  }

  private lead(leadId: string): TaskRecord {
    const lead = this.core.options.tasks.get(leadId);
    if (!isLead(lead) || !lead || TaskService.isClosed(lead))
      // i18n-exempt: served to a team lead's model
      throw new Error("Nothing was done. Your task has closed, and its crew with it.");
    return lead;
  }

  private note(record: TaskRecord, lead: TaskRecord, text: string): void {
    this.core.options.tasks.note(record.id, text, {
      news: true,
      actor: "firstmate",
      feed: false,
      data: { lead: lead.id },
      about: [lead.id],
    });
  }

  private async start(leadId: string, input: LeadCrewmateInput): Promise<string> {
    const lead = this.lead(leadId);
    const isChange = input.changes === true || (input.kind !== undefined && !isAnswerKind(input.kind));
    const refused = isChange ? await this.changeRefusal(lead, input) : undefined;
    if (refused) return `Nothing was started. ${refused}`;
    const unsaid = documentsUnsaid(input.documents);
    if (unsaid) return `Nothing was started. ${unsaid}`;
    const goal = input.intent.trim();
    if (!input.title.trim() || !goal)
      // i18n-exempt: served to a team lead's model
      return "Nothing was started. Give the crewmate a title and an intent, saying what done looks like.";
    const after = (input.after ?? []).map((ref) => this.mine(leadId, ref).id);
    let filed: Awaited<ReturnType<CrewCore["intake"]["commission"]>>;
    try {
      filed = await this.core.intake.commission({
        title: input.title,
        // No words of the captain's: what a lead writes is its own.
        intent: { goal, userWords: "", constraints: isChange ? [] : [{ kind: "read-only" }] },
        ...(lead.repoId ? { repoId: lead.repoId } : {}),
        parent: lead.id,
        ...(after.length > 0 ? { blockedBy: after } : {}),
        shape: {
          autonomy_ask: false,
          ...(input.kind ? { kind: input.kind } : {}),
          ...(input.difficulty ? { intelligence: input.difficulty } : {}),
          ...(input.documents ? { documents: input.documents } : {}),
        },
      });
    } catch (caught) {
      const why = caught instanceof Error ? caught.message : String(caught);
      return `Nothing was started. ${why.replace(NOTHING_SPAWNED, "").trim()}`;
    }
    filed.started?.catch((caught: unknown) =>
      console.warn("[crew] a team lead's crewmate did not start:", caught),
    );
    const record = this.core.options.tasks.get(filed.taskId);
    if (!record) throw new Error(`Task ${filed.taskId} no longer exists.`);
    this.note(record, lead, `${STARTED_BY_LEAD}, ${nameOf(lead)}`);
    // i18n-exempt: served to a team lead's model
    return `${nameOf(record)} is of your crew now. It starts when ${after.length > 0 ? "what it comes after has closed and " : ""}a place is free${isChange ? `, from what is committed on ${lead.branch} then` : ""}. ${WOKEN}`;
  }

  /** Why no crewmate can change files for this lead now, or undefined. */
  private async changeRefusal(lead: TaskRecord, { kind }: LeadCrewmateInput): Promise<string | undefined> {
    // i18n-exempt: served to a team lead's model
    if (kind !== undefined && isAnswerKind(kind))
      return `Work of the kind ${kind} answers and changes no files: leave out changes, or the kind.`;
    if (deliverableOf(lead) !== "change")
      return "Your own task ends with an answer, so your branch goes nowhere and a change of your crew would go with it.";
    if (!lead.branch || !lead.worktreeDir || lead.deviceId)
      return "You have no branch in a working copy on this Mac for its change to go into, so the change is yours to make.";
    // What it would miss is seen here rather than in its work.
    if (await this.core.options.workspace.hasUncommitted(lead.worktreeDir))
      return `You have changes that are not committed, and the crewmate starts from what is committed on ${lead.branch}. Commit them first.`;
    return undefined;
  }

  /** The merge card of a crewmate that its lead can act on, with the version it shows. */
  private mergeCard(
    record: TaskRecord,
  ): { after: "close" | "continue"; head: string; isBehind: boolean } | undefined {
    const open = openCurrentMerge(this.core, record);
    const card = open && !open.review ? this.core.cards.get(open.cardId) : undefined;
    const offer = record.delivery?.completionOffers?.find(
      (each) => each.cardId === card?.id && each.offerId === card?.offerId,
    );
    if (!open || !card || !offer?.headSha) return undefined;
    const isBehind = open.held === true || Boolean(this.core.cardActions.merges.mergeBehind(card, record));
    return { after: open.after, head: offer.headSha, isBehind };
  }

  private async merge(leadId: string, input: { task: string }): Promise<string> {
    const lead = this.lead(leadId);
    const record = this.mine(leadId, input.task);
    // i18n-exempt: served to a team lead's model
    const nothing = (why: string): string => `Nothing was merged. ${why}`;
    if (record.status !== "active") return nothing(`${nameOf(record)} is ${describeStatus(record)}.`);
    if (this.core.tasks.get(record.id)?.turn.busy) {
      const open = openCurrentMerge(this.core, record);
      if (open) this.core.cards.leadAsked(open.cardId);
      return nothing(`${nameOf(record)} is at work. You are woken when its turn ends.`);
    }
    const card = this.mergeCard(record);
    if (!card || card.isBehind)
      return nothing(
        `${nameOf(record)} has ${card ? "a merge card that doesn't show its newest commits" : "no merge card up"}. ${LEAD_TOOLS.write} asks it to show one.`,
      );
    const result = await this.core.settling.settle.mergeForLead(record.id, card.after, card.head);
    if (!result.ok) {
      const { left } = withoutForeign(result.text, { text: result.problem ?? "" });
      const why = left.replace(/^Cannot merge(?: yet)?: /, "");
      return nothing(`${why.charAt(0).toUpperCase()}${why.slice(1)}${/[.!?]$/.test(why) ? "" : "."}`);
    }
    this.note(record, lead, `merged by its team lead into ${lead.branch}`);
    const isOpen = !TaskService.isClosed(this.core.options.tasks.get(record.id) ?? record);
    // i18n-exempt: served to a team lead's model
    return `Merged ${nameOf(record)} into your branch, ${lead.branch}; your working copy has it.${isOpen ? " Its task stays open, as its card said or for what is still open on it." : " Its task closed."} Check that the whole still works.`;
  }

  private async write(leadId: string, input: { task: string; text: string }): Promise<string> {
    const lead = this.lead(leadId);
    const record = this.mine(leadId, input.task);
    const text = input.text.trim();
    // i18n-exempt: served to a team lead's model
    if (!text) return "Nothing was sent. The text is empty.";
    if (record.status === "open")
      // i18n-exempt: served to a team lead's model
      return `Nothing was sent. ${nameOf(record)} has not started, so it reads its brief alone: close it and start another when the brief is wrong.`;
    if (TaskService.isClosed(record))
      // i18n-exempt: served to a team lead's model
      return `Nothing was sent. ${nameOf(record)} has closed; start another crewmate for what is left.`;
    await this.core.steer.steerCrewmate(record.id, text, "firstmate", {
      via: "tool",
      behind: true,
      lead: true,
    });
    this.note(record, lead, "a message from its team lead");
    // i18n-exempt: served to a team lead's model
    return `Sent to ${nameOf(record)}. ${WOKEN}`;
  }

  private async stop(leadId: string, input: { task: string }): Promise<string> {
    const lead = this.lead(leadId);
    const record = this.mine(leadId, input.task);
    if (record.status !== "active")
      // i18n-exempt: served to a team lead's model
      return `Nothing was stopped. ${nameOf(record)} is ${describeStatus(record)}.`;
    await this.core.sessions.interruptCrewmate(record.id, "interrupt", {
      actor: "firstmate",
      via: "tool",
      decision: null,
    });
    this.note(record, lead, "stopped by its team lead");
    // i18n-exempt: served to a team lead's model
    return `Stopped ${nameOf(record)}. It keeps what it knows: ${LEAD_TOOLS.write} sets it to work again, ${LEAD_TOOLS.close} ends it.`;
  }

  private async close(
    leadId: string,
    input: { task: string; reason: string; confirm?: boolean },
  ): Promise<string> {
    this.lead(leadId);
    const named = this.core.options.tasks.resolve(input.task.trim());
    const record =
      this.filings(leadId).find((filing) => filing.record.id === named?.id)?.record ??
      this.mine(leadId, input.task);
    const reason = input.reason.trim();
    // i18n-exempt: served to a team lead's model
    if (!reason) return "Nothing was closed. Say why in reason, in a few words.";
    if (TaskService.isClosed(record)) return `${nameOf(record)} is already ${describeStatus(record)}.`;
    if (record.pendingSettle)
      // i18n-exempt: served to a team lead's model
      return `Nothing was closed. The change of ${nameOf(record)} is on its way into your branch.`;
    if (record.status === "open") {
      try {
        return this.core.intake.dropTask(record.id, {
          reason,
          ...(input.confirm ? { confirm: true } : {}),
        });
      } catch (caught) {
        if (caught instanceof TaskGraphRefusal) return caught.message;
        throw caught;
      }
    }
    const held = input.confirm ? undefined : this.closeHeld(record);
    if (held)
      return `Nothing was closed. ${nameOf(record)} ${held}. Pass confirm true to close it all the same.`;
    const answered = Boolean(record.outcome?.trim());
    await this.core.settling.closing.closeTask(
      record.id,
      answered
        ? { status: "done", reason: "answered", actor: "firstmate", text: reason, data: { lead: leadId } }
        : { status: "dropped", reason: "cancelled", actor: "firstmate", text: reason, data: { lead: leadId } },
    );
    // i18n-exempt: served to a team lead's model
    return `Closed ${nameOf(record)}${answered ? "" : ", which had reported nothing"}. What it worked on is saved.`;
  }

  /** What of a crewmate's a close would cut short. */
  private closeHeld(record: TaskRecord): string | undefined {
    // i18n-exempt: served to a team lead's model
    if (this.core.tasks.get(record.id)?.turn.busy) return "is at work";
    if (this.mergeCard(record)) return `has a change that is not merged; ${LEAD_TOOLS.merge} takes it into your branch`;
    if (this.waitingCard(record)) return `has a card that waits for you; ${LEAD_TOOLS.answerCard} answers it`;
    if (this.core.cards.snapshot().some((card) => card.taskId === record.id && card.actions.length > 0))
      return "has a card up that waits for the captain";
    const open = this.core.options.tasks.graph.closeRefusal(record.id);
    return open ? `has open tasks under it, ${open.tasks.map((task) => task.key).join(", ")}` : undefined;
  }

  /** A question of a crewmate that waits for its lead. */
  private waitingCard(record: TaskRecord): { id: string; title: string } | undefined {
    const { cards } = this.core;
    return cards
      .heldForLeads()
      .find(
        (card) =>
          card.taskId === record.id &&
          card.actions.length > 0 &&
          mergeActionsOf(card).length === 0 &&
          cards.isHeldForLead(card.id),
      );
  }

  private crew(leadId: string): string {
    this.lead(leadId);
    const { tasks } = this.core.options;
    const live = new Map(this.core.facts.crewStatus().map((entry) => [entry.taskId, entry]));
    const members = crewOf(tasks, leadId).filter((record) => !record.shape?.program_part);
    const filings = this.filings(leadId);
    // i18n-exempt: served to a team lead's model
    if (members.length === 0 && filings.length === 0) return `You have no crew yet; ${LEAD_TOOLS.start} starts a crewmate.`;
    const shown = members.map((record) => {
      const now = TaskService.isClosed(record) ? undefined : live.get(record.id);
      const card = TaskService.isClosed(record) ? undefined : this.mergeCard(record);
      const asks = TaskService.isClosed(record) ? undefined : this.waitingCard(record);
      return {
        task: record.key || record.id,
        title: record.title,
        status: describeStatus(record),
        ...(this.core.options.restartHold?.holds(record.id) ? { stoppedBy: "the captain" } : {}),
        ...(now?.crewmate ? { crewmate: now.crewmate } : {}),
        ...(now?.gate ? { waits: now.gate } : {}),
        ...(card ? { mergeCard: card.isBehind ? "shows an older version" : "waits for you", branch: record.branch } : {}),
        ...(asks ? { asksYou: asks.title, card: asks.id } : {}),
        ...(now?.lastReport ? { lastReport: now.lastReport } : {}),
      };
    });
    const filed = filings.map(({ record, from }) => ({
      task: record.key || record.id,
      title: record.title,
      status: "a follow-up, not started",
      filedBy: from.key || from.id,
    }));
    return JSON.stringify([...shown, ...filed], null, 2);
  }

  private tellFirstmate(task: TaskRuntime, input: { text: string }): string {
    const lead = this.lead(task.id);
    const text = input.text.trim();
    // i18n-exempt: served to a team lead's model
    if (!text) return "Nothing was sent. The text is empty.";
    this.core.hooks().notifyOp(
      {
        facts: {
          kind: "lead-asks",
          task: { id: lead.id, key: lead.key || lead.id, title: lead.title },
          crewmate: task.crewmate,
          text,
        },
      },
      "agent",
      lead.id,
    );
    // i18n-exempt: served to a team lead's model
    return "The first mate has it. It writes to you when it has an answer; go on with what does not need it.";
  }
}

/** Ends what of a lead's crew is still open: each crewmate's task closes, its work saved. */
type EndCrewmate = (taskId: string) => Promise<void>;

/**
 * A lead's crew never outlives it, whichever way it closes: every task of
 * its crew that is still open closes after it. A program ends with the task
 * that started it, and a review with the work it reads. Answers how to read
 * the record once at the start, for a quit between the two, and how to stop.
 */
export function endWithLeads(
  tasks: TaskService,
  end: EndCrewmate,
): { atStart: () => void; stop: () => void } {
  const ending = new Set<string>();
  const endUnder = (leadId: string): void => {
    for (const record of allUnder(tasks, leadId)) {
      if (TaskService.isClosed(record) || ending.has(record.id)) continue;
      if (record.shape?.program || record.shape?.program_part || TaskService.isDeliveryChild(record))
        continue;
      ending.add(record.id);
      end(record.id)
        .catch((caught: unknown) => console.warn("[crew] a task did not end with its lead:", caught))
        .finally(() => ending.delete(record.id));
    }
  };
  const isGone = (record: TaskRecord | undefined): record is TaskRecord =>
    isLead(record) && record !== undefined && TaskService.isClosed(record);
  // The listener must not write tasks, so what it hears is handled after the write.
  const stop = tasks.onChange(({ taskIds }) =>
    queueMicrotask(() => {
      for (const id of taskIds) if (isGone(tasks.get(id))) endUnder(id);
    }),
  );
  return {
    atStart: () => {
      const above = new Set(tasks.listLive().flatMap((record) => tasks.above(record.id) ?? []));
      for (const record of above) if (isGone(record)) endUnder(record.id);
    },
    stop,
  };
}
