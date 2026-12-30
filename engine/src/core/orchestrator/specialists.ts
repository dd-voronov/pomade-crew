import { escapeHtml } from "@shared/cardBodyMarkup";
import type { RunbookSkillFiles } from "@shared/runbooks";
import { OwnCoreValue } from "../ownCore";
import { crewOf, leadOf } from "./chain";
import type { GivenPiece } from "../session/given";
import type { TaskRecord } from "../storage/taskRecords";
import type { TaskService } from "../tasks/taskService";

/**
 * Specialists: crewmates with a role of their own, such as a tax advisor,
 * whom the host lists (`HostCapabilities.specialists`). A task's record
 * names its specialist (`WorkShape.specialist`); who that is, what it reads
 * and what it may touch is the host's word, asked for each time.
 */

/** Where a specialist works: a working copy of its own, the project's folder, or nowhere, only answering. */
export type SpecialistPlace = "worktree" | "folder" | "none";

/** The place of one session, as the host holds it. */
export type HostSpecialistPlace = {
  task: string;
  cwd: string;
  where: SpecialistPlace;
  /** The folders the app gave the task for its cards, pictures and temporary files. */
  own: string[];
};

/** What a specialist may use beside its files; each only to look. */
export type SpecialistReach = "web" | "browser" | "github";

export type HostSpecialist = {
  name: string;
  /** One line for whoever picks it. */
  for: string;
  tools: readonly SpecialistReach[];
  model?: "low" | "medium" | "high";
  where?: SpecialistPlace;
  /** With the place `folder`: the folder inside the project. */
  folder?: string;
  /** What its result card should have. */
  card?: string;
};

export type HostSpecialists = {
  /** Those the crew may start now; with `project`, for work in that folder. Must not throw. */
  list: (project?: string) => readonly HostSpecialist[];
  /** Why one of this name is not in the list, or undefined when nothing of it is there. */
  fault: (name: string) => string | undefined;
  /**
   * All a session of it reads as instructions, the crew's and the project's
   * with its own last, and its skills. `folder` is its project's or its
   * working copy of it; null without a project. Throws in plain words when
   * its own folder cannot serve one.
   */
  brief: (name: string, folder: string | null) => { instructions: readonly GivenPiece[]; skills: RunbookSkillFiles[] };
  /** Why no specialist works in this folder of a project's own, or undefined. */
  closedTo: (folder: string) => string | undefined;
  /**
   * The file with the sandbox profile its shell commands run under, which
   * leaves them its place to write in and no network. Written as it is asked
   * for; undefined where commands cannot be held.
   */
  shellLock: (place: HostSpecialistPlace) => string | undefined;
  /** The same for the process that runs its program's script. */
  programLock: () => string | undefined;
  /** Why a file is not its to write, or undefined when it is. */
  writeRefusal: (place: HostSpecialistPlace, path: string) => string | undefined;
  /** Keeps what the captain accepted into its notes; the same note of a task once. */
  saveNote: (name: string, note: { task: string; title: string; text: string }) => void;
};

const host = new OwnCoreValue<HostSpecialists>();

/** Named once as the core starts; absent, there are none and nobody is told of any. */
export function nameHostSpecialists(specialists: HostSpecialists | undefined): void {
  host.set(specialists);
}

export const hostSpecialists = (): HostSpecialists | undefined => host.get();

/** Whether anybody can be told of one now. */
export const hasSpecialists = (project?: string): boolean =>
  (host.get()?.list(project).length ?? 0) > 0;

/**
 * The specialist whose rules a task works under: its own, or, for a program
 * and each of its parts, that of the task that started the program. A part
 * reads a crewmate's instructions and reaches no further than who asked.
 */
export function specialistOf(tasks: TaskService, record: TaskRecord | undefined): string | undefined {
  const seen = new Set<string>();
  for (let at = record; at && !seen.has(at.id); ) {
    if (at.shape?.specialist) return at.shape.specialist;
    seen.add(at.id);
    at = at.shape?.program
      ? tasks.crewFilingOrigin(at.id)
      : at.shape?.program_part && at.parentId
        ? tasks.get(at.parentId)
        : undefined;
  }
  return undefined;
}

/** The lock of a program's process: a script a specialist wrote runs only where it reaches nothing but its parent. */
export function specialistProgramLock(tasks: TaskService, program: TaskRecord): string | undefined {
  if (specialistOf(tasks, program) === undefined) return undefined;
  const lock = host.get()?.programLock();
  // i18n-exempt: served to the specialist's model
  if (lock === undefined) throw new Error("A specialist's program can't be held to its place here, so it does not run.");
  return lock;
}

/** Why nobody of this name can be started, for whoever asked. */
export function unknownSpecialist(name: string, project?: string): string {
  const listed = host.get()?.list(project) ?? [];
  const fault = host.get()?.fault(name);
  // i18n-exempt: served to the model that asks for one, never shown to a person
  return [
    fault ? `The specialist "${name}" can't be started: ${fault}.` : `There is no specialist "${name}" for this work.`,
    listed.length > 0 ? `You can start: ${listed.map((each) => each.name).join(", ")}.` : "There is none to start.",
  ].join(" ");
}

/** Keeps the note of a result the captain took: their Accept on its card, or their merge of its change. */
export function keepAcceptedNote(
  tasks: TaskService,
  record: TaskRecord,
  close: { status: string; reason: string; actor: string; answerHandoff?: unknown },
): void {
  const name = record.shape?.specialist;
  const isTaken =
    close.status === "done" &&
    // What a team lead took from its crew the captain accepts on the lead's test card (`keepCrewNotes`).
    (((close.reason === "merged" || close.reason === "landed") && !leadOf(tasks, record.id)) ||
      (close.reason === "answered" && close.actor === "captain" && close.answerHandoff !== undefined));
  if (!name || !isTaken) return;
  const text = proposedNote(tasks.timeline(record.id));
  if (text) hostSpecialists()?.saveNote(name, { task: record.key || record.id, title: record.title, text });
}

/** A note that a team lead's test card offers the captain to keep. */
export type CrewNote = { name: string; id: string; task: string; title: string; text: string };

/** What the specialists of a lead's crew proposed with work the lead took, and nobody kept yet. */
export const crewNotes = (tasks: TaskService, leadId: string): CrewNote[] =>
  crewOf(tasks, leadId).flatMap((record) => {
    const name = record.shape?.specialist;
    const text = name && record.status === "done" ? proposedNote(tasks.timeline(record.id)) : undefined;
    return name && text ? [{ name, id: record.id, task: record.key || record.id, title: record.title, text }] : [];
  });

/** Keeps them on the captain's press. One that can't be written stays proposed, and a later test card shows it again. */
export function keepCrewNotes(tasks: TaskService, notes: readonly CrewNote[]): void {
  const specialists = hostSpecialists();
  if (!specialists) return;
  for (const { id, name, task, title, text } of notes) {
    try {
      specialists.saveNote(name, { task, title, text });
      tasks.note(id, "its note was kept", { news: false, actor: "captain", feed: false, data: { specialistNote: "" } });
    } catch (caught) {
      console.warn(`[crew] the note of ${task} was not kept:`, caught);
    }
  }
}

/** Notes as a card shows them, plain text whatever is in them. */
export const noteLines = (note: string): string =>
  note
    .split(/\n+/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");

type NoteEvent = { data?: Record<string, unknown> | null | undefined };

/** The note a result card proposed, kept on the task's timeline as the card went up. */
export function proposedNote(timeline: readonly NoteEvent[]): string | undefined {
  const kept = timeline.findLast((event) => event.data && "specialistNote" in event.data)?.data?.["specialistNote"];
  return typeof kept === "string" && kept.trim() ? kept : undefined;
}
