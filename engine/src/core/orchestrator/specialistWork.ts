import { mkdirSync } from "node:fs";
import { STARTED_BY_LEAD } from "@shared/leadStart";
import type { RunbookSkillFiles } from "@shared/runbooks";
import type { GivenPiece } from "../session/given";
import type { SessionLimits } from "../session/session";
import type { CrewmateToolDelegate, SpecialistTools } from "../session/tools";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";
import { emittedAction } from "../pi/cardTool";
import { NOTHING_SPAWNED } from "../pi/crewTools";
import { ACCEPT_RESULT, isResultCard, RESULT_CARD, REWORK_RESULT, SPECIALIST_TOOLS } from "../axi/specialistTools";
import { type SpecialistFacts, specialistInstructions } from "../prompts/specialistInstructions";
import { SPECIALIST_OUTSIDE, specialistHold } from "../policy/specialistGate";
import { crewmateCardId } from "./cardEmit";
import { crewOf, isLead, leadOf } from "./chain";
import type { CrewCore } from "./crewCore";
import type { TaskRuntime } from "./crewRuntime";
import type { CrewmateSpec } from "./crewSession";
import { OutsideDoor } from "./specialistOutside";
import { type HostSpecialist, type HostSpecialistPlace, hostSpecialists, noteLines, specialistOf, type SpecialistPlace } from "./specialists";
import { specialistFiling, type StartSpecialistInput } from "./specialistStart";
import { deliverableOf } from "./workShape";

/** Git tidies nothing up beside a commit, for the lock leaves it no place to, and signs nothing: its key's keeper is out of reach. */
const QUIET_GIT = {
  GIT_CONFIG_COUNT: "3",
  GIT_CONFIG_KEY_0: "gc.auto",
  GIT_CONFIG_VALUE_0: "0",
  GIT_CONFIG_KEY_1: "maintenance.auto",
  GIT_CONFIG_VALUE_1: "false",
  GIT_CONFIG_KEY_2: "commit.gpgsign",
  GIT_CONFIG_VALUE_2: "false",
};

type Hooks = Omit<CrewmateSpec, "taskId" | "machineId" | "cwd">;

/** The rules one session is opened under, and what it is served. */
export type SpecialistSession = {
  limits: SessionLimits;
  env: Record<string, string>;
  /** Of the specialist itself; a part of its program has neither. */
  tools?: SpecialistTools;
  served?: SpecialistServed;
};

/** What a specialist's session is opened with beside a crewmate's. */
export type SpecialistServed = {
  facts: SpecialistFacts;
  /** Its own instructions and notes, as its folder has them now. */
  own: readonly GivenPiece[];
  skills: RunbookSkillFiles[];
};

/**
 * The callbacks of a crewmate that a specialist, and a part of a program it
 * started, keep: cards, reports, its record, and reading. Everything a
 * crewmate gains stays away from it until it is named here.
 */
const KEPT = [
  "onSpeed",
  "actionGate",
  "hooks",
  "requestedSpeed",
  "workBranch",
  "ownBranch",
  "picturesDir",
  "cardBodiesDir",
  "evidenceDir",
  "tempDir",
  "handoverDir",
  "protectedPlaces",
  "mediaProbe",
  "typefaceProbe",
  "contributionNotes",
  "onCard",
  "onCardRefused",
  "onCloseCard",
  "onFollowup",
  "onStartProgram",
  "onProgress",
  "onReport",
  "onReply",
  "onReviseRequiredAction",
  "onReadCard",
  "onQueryTasks",
] as const satisfies readonly (keyof Hooks)[];

/** Those of the tools it was given for reading GitHub. */
const GITHUB = ["onGithubRead", "onReadWorkflow"] as const satisfies readonly (keyof Hooks)[];

const placeOf = (record: TaskRecord): SpecialistPlace =>
  deliverableOf(record) === "answer" ? "none" : record.shape?.in_place ? "folder" : "worktree";

const nameOf = (record: Pick<TaskRecord, "key" | "id" | "title">): string =>
  `${record.key || record.id} "${record.title}"`;

// i18n-exempt: served to a team lead's model
const startableWords = (all: readonly HostSpecialist[]): string =>
  `**The captain's specialists**, whom you start with ${SPECIALIST_TOOLS.start} for work of their field: ${all.map((each) => `${each.name}: ${each.for}`).join("; ")}.`;

/** What a specialist's task has beside, and in place of, a crewmate's (`docs/SPECIALISTS.md`). */
export class SpecialistWork {
  constructor(private readonly core: CrewCore) {}

  /** The hooks of a task as a specialist's rules leave them; any other's are given back as they are. */
  hooksFor(task: TaskRuntime, hooks: Hooks): Hooks {
    const record = this.core.options.tasks.get(task.id);
    const startable =
      isLead(record) && hooks.lead ? hostSpecialists()?.list(this.projectOf(record)?.path) : undefined;
    if (startable?.length)
      return {
        ...hooks,
        startable: startableWords(startable),
        onStartSpecialist: (input) => this.startForLead(task.id, input),
      };
    const name = record && specialistOf(this.core.options.tasks, record);
    if (!record || name === undefined) return hooks;
    const listed = this.listed(name);
    const kept: Partial<Record<keyof Hooks, unknown>> = {};
    for (const member of [...KEPT, ...(listed.tools.includes("github") ? GITHUB : [])])
      if (hooks[member] !== undefined) kept[member] = hooks[member];
    if (hostSpecialists()?.programLock() === undefined) delete kept.onStartProgram;
    return {
      ...(kept as Hooks),
      noRepositorySkills: true,
      asSpecialist: (at) => this.session(record, name, at),
      ...(record.shape?.specialist
        ? {
            specialist: {
              showResult: (input) => this.showResult(task, input),
              // Its session names the door as it opens.
              runOutside: async () => "Nothing ran: this session has no way out.",
            },
            onCard: (card, signal) => {
              if (card.id && isResultCard(card.id.slice(card.id.startsWith("card-") ? crewmateCardId(task.id, "").length : 0)))
                // i18n-exempt: served to a specialist's model
                throw new Error("Card refused: your result goes up with show_result, not with emit_card.");
              if (card.actions?.some(({ effect }) => effect?.kind === "merge" || effect?.kind === "settle"))
                // i18n-exempt: served to a specialist's model
                throw new Error("Card refused: what ends your task goes up with show_result, not with emit_card.");
              return hooks.onCard?.(card, signal);
            },
          }
        : {}),
    };
  }

  /** The specialist as the host has it now; a session without one cannot be opened. */
  private listed(name: string): HostSpecialist {
    const found = hostSpecialists()?.list().find((each) => each.name === name);
    if (found) return found;
    const fault = hostSpecialists()?.fault(name);
    throw new Error(
      `The specialist "${name}" can't work now: ${fault ?? "its folder is gone."}`,
    );
  }

  /** Read as the session opens: a folder changed since holds from here on. */
  private session(
    record: TaskRecord,
    name: string,
    at: Parameters<NonNullable<CrewmateSpec["asSpecialist"]>>[0],
  ): SpecialistSession {
    const listed = this.listed(name);
    const isItself = record.shape?.specialist !== undefined;
    const host = hostSpecialists();
    const place: HostSpecialistPlace = {
      task: record.id,
      cwd: at.cwd,
      // A part looks things up for the one that asked, who writes the paper.
      where: isItself ? placeOf(record) : "none",
      own: [at.evidenceDir, at.cardBodiesDir, at.picturesDir, at.tempDir, at.handoverDir].filter(
        (folder) => folder !== undefined,
      ),
    };
    for (const folder of place.own) mkdirSync(folder, { recursive: true });
    const shellLock = host?.shellLock(place);
    const door = new OutsideDoor(at.cwd);
    const isOutside = (tool: string): boolean => tool === SPECIALIST_OUTSIDE;
    const task = this.core.tasks.get(record.id);
    return {
      env: {
        ...QUIET_GIT,
        ...(at.tempDir === undefined ? {} : { TMPDIR: at.tempDir }),
      },
      limits: {
        holds: (tool, input) =>
          specialistHold(
            {
              tools: listed.tools,
              // Written anew for each command: what is closed may have changed, or the branch.
              isShellHeld: () => shellLock !== undefined && host?.shellLock(place) === shellLock,
              writeRefusal: (path) =>
                host ? host.writeRefusal(place, path) : "Nobody can say whether it is yours.",
            },
            tool,
            input,
          ),
        asked: (tool, input) => (isOutside(tool) ? door.asked(input) : input),
        allowed: (tool, input) => {
          if (isOutside(tool)) door.allow(input);
        },
        ...(shellLock === undefined ? {} : { shellLock }),
      },
      ...(isItself && task
        ? {
            served: this.served(record, listed, at.cwd),
            tools: {
              showResult: (input) => this.showResult(task, input),
              runOutside: (command, signal) => door.run(command, signal),
            },
          }
        : {}),
    };
  }

  private served(record: TaskRecord, listed: HostSpecialist, cwd: string): SpecialistServed {
    const project = this.projectOf(record);
    // In the project's folder it may work in one inside, which has no instructions of the project's.
    const folder = project ? (record.shape?.in_place ? project.path : cwd) : null;
    const brief = hostSpecialists()?.brief(listed.name, folder);
    if (!brief) throw new Error(`The specialist "${listed.name}" can't work now: its folder is gone.`);
    return {
      facts: {
        name: listed.name,
        where: placeOf(record),
        tools: listed.tools,
        ...(listed.card ? { card: listed.card } : {}),
        ...(leadOf(this.core.options.tasks, record.id) ? { isUnderLead: true } : {}),
      },
      own: brief.instructions,
      skills: brief.skills,
    };
  }

  private projectOf(record: TaskRecord | undefined) {
    return record?.repoId ? this.core.options.repos.get(record.repoId) : undefined;
  }

  private async startForLead(
    leadId: string,
    input: StartSpecialistInput & { after?: string[] },
  ): Promise<string> {
    const { tasks } = this.core.options;
    const lead = tasks.get(leadId);
    // i18n-exempt: served to a team lead's model
    const nothing = (why: string): string => `Nothing was started. ${why}`;
    if (!lead || !isLead(lead) || TaskService.isClosed(lead))
      return nothing("Your task has closed, and its crew with it.");
    const crew = new Set(crewOf(tasks, leadId).map(({ id }) => id));
    const after: string[] = [];
    for (const ref of input.after ?? []) {
      const found = tasks.resolve(ref.trim());
      if (!found || !crew.has(found.id)) return nothing(`"${ref}" is no task of your crew.`);
      after.push(found.id);
    }
    const filing = specialistFiling(input, this.projectOf(lead));
    if ("refused" in filing) return nothing(filing.refused);
    try {
      const filed = await this.core.intake.commission({
        ...filing,
        parent: lead.id,
        ...(after.length > 0 ? { blockedBy: after } : {}),
      });
      filed.started?.catch((caught: unknown) =>
        console.warn("[crew] a team lead's specialist did not start:", caught),
      );
      const record = tasks.get(filed.taskId);
      if (!record) throw new Error(`Task ${filed.taskId} no longer exists.`);
      tasks.note(record.id, `${STARTED_BY_LEAD}, ${nameOf(lead)}`, {
        news: true,
        actor: "firstmate",
        feed: false,
        data: { lead: lead.id },
        about: [lead.id],
      });
      // i18n-exempt: served to a team lead's model
      return `${nameOf(record)}, the specialist "${filing.shape.specialist}", is of your crew now. It starts when ${after.length > 0 ? "what it comes after has closed and " : ""}a place is free. End your turn when you have nothing else to do; you are woken when it reports.`;
    } catch (caught) {
      const why = caught instanceof Error ? caught.message : String(caught);
      return nothing(why.replace(NOTHING_SPAWNED, "").trim());
    }
  }

  /**
   * The id the result goes up under: the open card's, or a new one once the
   * captain chose on the last and that choice reached the specialist. A
   * choice still on its way keeps the id, whose refusal carries it.
   */
  private resultCard(taskId: string): string {
    for (let next = 1; ; next++) {
      const id = next === 1 ? RESULT_CARD : `${RESULT_CARD}-${next}`;
      const full = crewmateCardId(taskId, id);
      const past = this.core.cards.past(full);
      const isAnswered =
        past?.ending.how === "chose" &&
        (past.ending.by ?? "captain") === "captain" &&
        !this.core.options.inbox.holdsUndeliveredChoice(taskId, full);
      if (!isAnswered) return id;
    }
  }

  /** The one card with the result: the captain takes it, which ends the task, or says what to change. Under a team lead the lead does, and the note waits for the captain on the lead's test card. */
  private async showResult(
    task: TaskRuntime,
    input: Parameters<SpecialistTools["showResult"]>[0],
  ): Promise<string> {
    const { tasks } = this.core.options;
    const isUnderLead = leadOf(tasks, task.id) !== undefined;
    const note = input.note?.trim();
    const record = tasks.get(task.id);
    const isChange = record !== undefined && placeOf(record) === "worktree";
    // What is not committed would not go in, and the card would not say so.
    if (isChange && record.worktreeDir && (await this.core.options.workspace.hasUncommitted(record.worktreeDir, "new")))
      return "Nothing was shown: you have changes that are not committed. Commit them first.";
    const shown = await this.core.crewmateCards.crewmateCardWrite(task, {
      id: this.resultCard(task.id),
      title: input.title,
      ...(isChange ? { requiredActions: [] } : {}),
      body: `${input.body}${note ? noteOnCard(note, isUnderLead) : ""}`,
      // i18n-exempt: the buttons of the captain's own card, as the rest of the crew's cards are worded
      actions: isChange
        ? [
            emittedAction({ id: "merge", default: true, effect: { kind: "merge", after: "close" } }),
            { id: REWORK_RESULT, label: "Ask for changes" },
          ]
        : [
            { id: ACCEPT_RESULT, label: "Accept", default: true },
            { id: REWORK_RESULT, label: "Ask for changes" },
          ],
    } as Parameters<NonNullable<CrewmateToolDelegate["onCard"]>>[0]);
    // What the card shows is what the captain's yes keeps, so a result shown again without a note takes it back.
    tasks.note(task.id, note ? "proposed a note for its later tasks" : "showed its result", {
      news: false,
      actor: "crewmate",
      feed: false,
      data: { specialistNote: note ?? "" },
    });
    const said = typeof shown === "string" ? shown : undefined;
    // i18n-exempt: served to a specialist's model
    return `Your result is on its card. Report as finished and end your turn: ${isUnderLead ? "your team lead takes it and closes the task" : "the task closes when the captain accepts it"}, and their words bring you back if something is to change.${said ? ` ${said}` : ""}`;
  }
}

/** The note as the card shows it. */
function noteOnCard(note: string, isUnderLead: boolean): string {
  // i18n-exempt: on the captain's card, worded as the crew's cards are
  const when = isUnderLead
    ? "The captain is asked on the team lead's test card whether this goes into the specialist's notes for its later tasks:"
    : "If you accept, this goes into the specialist's notes for its later tasks:";
  return `<h3>For its notes</h3><p>${when}</p>${noteLines(note)}`;
}
