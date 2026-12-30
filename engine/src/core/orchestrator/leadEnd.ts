import { basename, extname } from "node:path";
import { escapeHtml } from "@shared/cardBodyMarkup";
import { type Card, cardAnswerer } from "@shared/cards";
import { OWNER_TESTED_OP } from "@shared/hostOps";
import { mergeActionsOf } from "@shared/mergeHeld";
import { LEAD_TOOLS } from "../axi/leadTools";
import { lintCrewmateCard } from "../pi/cardLint";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";
import { crewmateCardId } from "./cardEmit";
import { crewOf, isLead, leadNext } from "./chain";
import type { CrewCore } from "./crewCore";
import type { TaskRuntime } from "./crewRuntime";
import { openCurrentMerge } from "./settleRefusals";
import { type CrewNote, crewNotes, keepCrewNotes, noteLines } from "./specialists";
import { workspaceOf } from "./taskClose";
import type { TypedWake } from "./wakes";

/** The button of a test card, which the host adds and only the captain presses. */
export const TESTED_LABEL = "I have tested it, it is done";
const TEST_CARD = "tested";

/** Whether the card asks the captain to say that a team lead's work is tested. */
export const isTestCard = (card: Pick<Card, "actions">): boolean =>
  card.actions.some(({ effect }) => effect?.kind === "host" && effect.op === OWNER_TESTED_OP);

const PAGES = new Set([".md", ".rst", ".adoc", ".org"]);
/** Read by people beside a project's pages, and by programs anywhere else. */
const BESIDE_PAGES = new Set([".mdx", ".txt", ".html", ".csv", ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]);
const NAMED = /^(readme|changelog|changes|history|license|licence|notice|authors|contributors|backlog|todo)$/i;

/** Whether a path of the project is a document: closing work changes nothing else. */
export function isDocument(path: string): boolean {
  const kind = extname(path).toLowerCase();
  if (PAGES.has(kind)) return true;
  if (kind === "") return NAMED.test(basename(path));
  return BESIDE_PAGES.has(kind) && path.split("/").slice(0, -1).some((folder) => /^(docs?|documentation)$/i.test(folder));
}

/** What the closing work's merge card says of its documents; Crew's card makes each name a link (`data-crew-documents`). */
export function documentsStrip(paths: readonly string[]): string {
  const rows = paths.map((path) => `<li><code>${escapeHtml(path)}</code></li>`).join("");
  return `<section data-crew-documents><p>Documents this changes:</p><ul>${rows}</ul></section>`;
}

/** Names on the test card the task of each note it shows: the press keeps these and no others. */
const noteMark = (id: string): string => `data-crew-note="${escapeHtml(id)}"`;

/** What the test card says of the notes its button keeps. */
function notesStrip(notes: readonly CrewNote[]): string {
  if (notes.length === 0) return "";
  // i18n-exempt: on the captain's card, worded as the crew's cards are
  return `<h3>For the specialists' notes</h3><p>Your press also keeps what they learned here for their later tasks. If you don't want it, say so under this card.</p>${notes
    .map(({ id, name, text }) => `<section ${noteMark(id)}><p><strong>${escapeHtml(name)}</strong></p>${noteLines(text)}</section>`)
    .join("")}`;
}

/**
 * A team lead after its merge (`WorkShape.lead_end`). It stays until the
 * captain has said on its test card that the work is tested, then does the
 * project's closing work, whose commit has a merge card of its own, and ends
 * its task itself. A merge of anything but documents makes a test due again.
 */
export class LeadEnd {
  constructor(private readonly core: CrewCore) {}

  private record(leadId: string): TaskRecord {
    const record = this.core.options.tasks.get(leadId);
    // i18n-exempt: served to a team lead's model
    if (!record || !isLead(record) || TaskService.isClosed(record)) throw new Error("Nothing was done. Your task has closed.");
    return record;
  }

  private testCard(leadId: string): Card | undefined {
    return [...this.core.cards.values()].find((card) => card.taskId === leadId && isTestCard(card));
  }

  /** What of the lead's work is not where the captain can test it, or would be lost with its task. */
  private async unfinished(record: TaskRecord): Promise<string | undefined> {
    const { tasks, workspace } = this.core.options;
    const crew = crewOf(tasks, record.id).filter((member) => !TaskService.isClosed(member));
    // i18n-exempt: served to a team lead's model
    if (crew.length > 0)
      return `Still open in your crew: ${crew.map((member) => `${member.key || member.id} "${member.title}"`).join(", ")}. Close each first.`;
    if (record.pendingSettle) return "Your merge is under way. You are woken when it is done.";
    if (openCurrentMerge(this.core, record) || this.ownMerge(record.id))
      return "Your merge card is still up. Its change must be merged first, or take the card down with close_card.";
    if (record.delivery?.mergeAuthorization?.status === "standing")
      return "Your merge is approved and has not run yet. You are woken when it has.";
    if (!record.branch || !record.worktreeDir || record.deviceId) return undefined;
    const at = workspaceOf(record);
    const work = await workspace.taskWorkStatus(at, { strict: true });
    if (work.dirty)
      return "Your working copy has files that are in no commit. Commit what belongs to the work and merge it, and take the rest away.";
    if (work.unlandedCommits === 0) return undefined;
    // A pull request merged as one commit leaves its own commits off the main branch.
    const tip = await workspace.branchHead(at.repoDir, at.branch);
    if (tip && record.delivery?.ci === "merged" && record.delivery.headSha === tip) return undefined;
    if (tip && (await workspace.reviewChangedFiles(at.repoDir, tip))?.length === 0) return undefined;
    return `Your branch has ${work.unlandedCommits === 1 ? "a commit that is" : `${work.unlandedCommits} commits that are`} not on the main branch. Show your merge card first.`;
  }

  private ownMerge(leadId: string): boolean {
    return [...this.core.cards.values()].some((card) => card.taskId === leadId && mergeActionsOf(card).length > 0);
  }

  /** `show_test_card`: asks the captain to test, with the one button that says it is done. */
  async showTest(task: TaskRuntime, input: { title: string; body: string; leaveOutNotes?: boolean }): Promise<string> {
    // i18n-exempt: served to a team lead's model
    const nothing = (why: string): string => `No card was shown. ${why}`;
    const before = this.record(task.id);
    if (leadNext(before) === "finish")
      return nothing(`The captain has said that it is tested. Do the closing work, then ${LEAD_TOOLS.finish}.`);
    const title = input.title.trim();
    if (!title || !input.body.trim()) return nothing("Give it a title, and a body that says what to test and how.");
    // A report of this turn is on the record once the turn ends.
    const reported = before.delivery?.finishedAt !== undefined || task.explicitDeclared?.finished === true;
    if (leadNext(before) === undefined && !reported)
      return nothing(
        "Nothing of yours is merged. Show your merge card first; when your task has nothing to merge, report your result with finished true first.",
      );
    const unfinished = await this.unfinished(before);
    if (unfinished) return nothing(unfinished);
    const lint = lintCrewmateCard({ title, body: input.body, actions: [] });
    if (lint) return nothing(lint);
    this.record(task.id);
    const { cards } = this.core;
    const open = this.testCard(task.id);
    if (open?.awaiting === "answer")
      return nothing("The captain wrote under your test card. Answer there with reply first.");
    let id = open?.id;
    for (let round = 1; id === undefined; round++) {
      const next = round === 1 ? TEST_CARD : `${TEST_CARD}-${round}`;
      if (!cards.stored(crewmateCardId(task.id, next))) id = next;
    }
    const notes = input.leaveOutNotes ? [] : crewNotes(this.core.options.tasks, task.id);
    const shown = cards.emitCrewmateCard(
      task.id,
      {
        id,
        title,
        body: `${input.body}${notesStrip(notes)}`,
        // The press is no result of the task: it goes on with the closing work.
        continues: true,
        actions: [
          { id: TEST_CARD, label: TESTED_LABEL, default: true, effect: { kind: "host", op: OWNER_TESTED_OP, arg: task.id } },
        ],
      },
      task.title,
      task.session?.modelLabel() ?? task.session?.modelRef()?.id ?? "Unknown model",
      undefined,
      true,
      true,
    );
    // i18n-exempt: served to a team lead's model
    const offered = notes.length > 0 ? ` It also offers what your specialists noted for their later tasks, which their press keeps; if they don't want that, show the card again with leave_out_notes true.` : "";
    return `The captain gets the card ${shown} as your turn ends.${offered} End your turn: you are woken when they press it or write under it, however long that takes, and nothing nudges you meanwhile.`;
  }

  /**
   * The documents of a lead's closing work, for its merge card; undefined
   * for any other change, and for one nobody could read.
   */
  async closingDocuments(record: TaskRecord, head: string): Promise<string[] | undefined> {
    if (leadNext(record) !== "finish" || !record.repoDir) return undefined;
    const files = await this.core.options.workspace.reviewChangedFiles(record.repoDir, head).catch(() => null);
    return files && files.length > 0 && files.every(isDocument) ? files : undefined;
  }

  /** The lead's own merge card is up. One of anything but closing work makes the captain's test due again. */
  mergeShown(leadId: string, documents: readonly string[] | undefined): string {
    const record = this.core.options.tasks.get(leadId);
    if (!record || !isLead(record)) return "";
    const card = this.testCard(leadId);
    // What it asks to test is no longer the whole of the work.
    if (card) this.core.cards.takeDown(card.id, "its team lead has more to merge");
    if (documents || leadNext(record) !== "finish") return "";
    this.core.options.tasks.placement.setLeadEnd(leadId, { tested: undefined });
    // i18n-exempt: served to a team lead's model
    return ` It changes more than documents, so what the captain said they tested no longer holds: once it is merged, ask them again with ${LEAD_TOOLS.showTestCard}.`;
  }

  /** Whether this press is one the card may take: the card's own lead, still at it. */
  mayPress(card: Card, arg: string | undefined): boolean {
    const record = card.taskId ? this.core.options.tasks.get(card.taskId) : undefined;
    return arg === card.taskId && isLead(record) && cardAnswerer(card) === "crewmate" && leadNext(record) !== "finish";
  }

  /** The press, in the transaction that closes its card: the record and the wake commit with it. */
  tested(card: Card, words: string | undefined): void {
    const { inbox, tasks } = this.core.options;
    const leadId = card.taskId as string;
    tasks.placement.setLeadEnd(leadId, { tested: this.core.now() });
    keepCrewNotes(tasks, crewNotes(tasks, leadId).filter(({ id }) => card.body.includes(noteMark(id))));
    const wake: TypedWake & { once: string } = {
      facts: { kind: "owner-tested", card: card.title, text: words?.trim() ?? "" },
      once: `owner-tested:${card.id}:${card.lifecycleId ?? ""}`,
    };
    this.core.facts.admit(leadId, inbox.enqueueSteerOnce(leadId, wake));
  }

  /** `finish_work`: the task closes once this turn has ended. */
  async finish(task: TaskRuntime, input: { summary: string }): Promise<string> {
    // i18n-exempt: served to a team lead's model
    const nothing = (why: string): string => `Your task stays open. ${why}`;
    const summary = input.summary.trim();
    if (!summary) return nothing("Say in summary what came of the task.");
    const refused = await this.notYet(this.record(task.id));
    if (refused) return nothing(refused);
    this.core.options.tasks.placement.setLeadEnd(task.id, { finish: summary });
    // i18n-exempt: served to a team lead's model
    return "Your task closes when this turn ends, and the first mate gets your summary. End the turn now; no report is needed.";
  }

  private async notYet(record: TaskRecord): Promise<string | undefined> {
    // i18n-exempt: served to a team lead's model
    if (leadNext(record) !== "finish")
      return this.testCard(record.id)
        ? "The captain has not said yet that it is tested: your test card waits for them."
        : `The captain has not said that it is tested. Ask them with ${LEAD_TOOLS.showTestCard}; only their press on it lets you end.`;
    const unfinished = await this.unfinished(record);
    if (unfinished) return unfinished;
    const card = [...this.core.cards.values()].find((each) => each.taskId === record.id && each.actions.length > 0);
    return card && `Your card "${card.title}" still waits for the captain.`;
  }

  /** A turn of the lead has ended: whether its task closes now, so that nothing else starts on it. */
  turnEnded(leadId: string): boolean {
    const { inbox, tasks } = this.core.options;
    const record = tasks.get(leadId);
    if (record?.shape?.lead_end?.finish === undefined || !isLead(record) || TaskService.isClosed(record)) return false;
    if (this.core.facts.ownerHold(leadId)) return false;
    // Words that came meanwhile are read first, and the lead then ends anew.
    if (inbox.allFor(leadId).length > 0) {
      tasks.placement.setLeadEnd(leadId, { finish: undefined });
      // i18n-exempt: served to a team lead's model
      inbox.enqueue(leadId, { facts: { kind: "lead-stays", why: "Something came in before you ended. Read it first." } });
      return false;
    }
    void this.close(record);
    return true;
  }

  private async close(record: TaskRecord): Promise<void> {
    const { tasks } = this.core.options;
    const summary = record.shape?.lead_end?.finish ?? "";
    try {
      const refused = await this.notYet(record);
      if (refused) {
        tasks.placement.setLeadEnd(record.id, { finish: undefined });
        await this.core.steer.steerInternal(
          record.id,
          { facts: { kind: "lead-stays", why: refused } },
          { actor: "supervisor", via: "supervision", decision: null, cardId: null },
        );
        return;
      }
      await this.core.settling.closing.closeTask(
        record.id,
        {
          status: "done",
          reason: "finished",
          actor: "host",
          text: `finished: ${summary}`,
          data: { completionEvidence: summary },
        },
        { recordBeforeStop: true },
      );
      this.core.hooks().notifyOp(
        {
          facts: {
            kind: "lead-ended",
            task: { id: record.id, key: record.key || record.id, title: record.title },
            text: summary,
          },
          once: `lead-ended:${record.id}`,
        },
        "agent",
        record.id,
      );
    } catch (caught) {
      console.warn(`[crew] ${record.key || record.id} could not end:`, caught);
    }
  }

  /** At the start of the app: a lead that a quit found between its last word and its end. */
  atStart(): void {
    for (const record of this.core.options.tasks.listLive())
      if (record.shape?.lead_end?.finish !== undefined) this.turnEnded(record.id);
  }
}
