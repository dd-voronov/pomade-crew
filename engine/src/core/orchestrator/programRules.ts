import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";
import { allUnder, isLead } from "./chain";
import type { CrewCore } from "./crewCore";
import type { TaskRuntime } from "./crewRuntime";
import type { CrewSupervisorOptions } from "./crewSupervisorOptions";

/**
 * What the host holds of the programs its crewmates start
 * (`HostCapabilities.programRules`). Under a host that gives none, a program
 * starts whatever its bound, a bound is raised on the captain's words, and a
 * program outlives the task that started it.
 */
export type HostProgramRules = {
  /**
   * How many parts one task's programs may file in all before the captain is
   * asked; `Infinity` when they are not asked. Read at each start and raise.
   */
  freeParts(): number;
};

/** The programs a task started, whatever became of them. */
export function programsOf(tasks: TaskService, taskId: string): TaskRecord[] {
  return tasks.graph.linksTo(taskId).flatMap((link) => {
    if (link.type !== "discovered-from" || link.actor !== "crewmate") return [];
    const program = tasks.get(link.fromId);
    return program?.shape?.program ? [program] : [];
  });
}

const boundOf = (program: TaskRecord): number => program.shape?.program?.bound ?? 0;

/** What the captain is asked about: this task's parts in all, and how many the rest of its programs have. */
export type PartsInAll = { all: number; others: number };

/** The parts of a task's programs with `bound` for one of them, `raised`, or for a new one. */
export function partsInAll(tasks: TaskService, taskId: string, bound: number, raised?: string): PartsInAll {
  const others = programsOf(tasks, taskId)
    .filter((program) => program.id !== raised)
    // One that ended files nothing more.
    .map((program) =>
      TaskService.isClosed(program) ? tasks.graph.programPartCounts(program.id).parts : boundOf(program),
    )
    .reduce((sum, parts) => sum + parts, 0);
  return { all: others + bound, others };
}

/** Whether a text has this very number, not as a piece of a longer one. */
export function saysNumber(text: string, number: number): boolean {
  return new RegExp(`(?<![\\d.,:/#-])${number}(?![\\d:/-]|[.,]\\d)`).test(text);
}

/**
 * Whether the captain named this many parts to the task: in a message of
 * theirs it was filed from, or in what started or reached its running turn,
 * their reply, their line in its Crewmate tab, or the button they pressed on
 * its card. Only words of theirs count: never a card's own text, the first
 * mate's relay of them, or a choice the app made for them.
 */
export function captainNamed(core: CrewCore, task: Pick<TaskRuntime, "id" | "turn">, parts: number): boolean {
  const { tasks, inbox } = core.options;
  const said = tasks.capture.asksFor(task.id).map((ask) => ask.text);
  for (const id of task.turn.rows) {
    const facts = inbox.get(id)?.facts;
    if (facts?.kind === "thread-reply") said.push(facts.words);
    if (facts?.kind === "crewmate-tab-line") said.push(facts.captainText ?? facts.words);
    if (facts?.kind === "card-choice" && facts.source === "chrome" && !facts.automatic) said.push(facts.choice.label);
  }
  return said.some((words) => saysNumber(words, parts));
}

/**
 * Why the task's programs may not have this many parts now, or undefined
 * when they may: the host's free number covers them, a program of this task
 * was already let have as many, or the captain named the number.
 */
export function partsRefusal(
  options: Pick<CrewSupervisorOptions, "tasks" | "programRules">,
  taskId: string,
  { all, others }: PartsInAll,
  isNamed: () => boolean,
  /** The call to repeat once they answered. */
  again: string,
): string | undefined {
  const free = options.programRules?.freeParts();
  if (free === undefined || all <= free) return undefined;
  // Such as one whose script failed before it filed them: the same start again asks nothing new.
  if (programsOf(options.tasks, taskId).some((program) => boundOf(program) >= all)) return undefined;
  if (isNamed()) return undefined;
  const sum = others > 0 ? ` (${others} of them in programs it started before)` : "";
  return `That makes ${all} parts in all for this task${sum}, and more than ${free} need the captain's yes. Ask on a card: say how many parts and what they are for, with one button whose label has the number, such as "Start ${all} parts", and no number on the others. Then ${again} in the turn their answer starts. The app looks for the number ${all} in the button they press or in their own words; what you or the first mate say of their answer does not count.`;
}

/** Why a program ends with the task that started it, or undefined while that task is at work. */
function starterGone(starter: TaskRecord | undefined): string | undefined {
  if (!starter) return undefined;
  if (TaskService.isClosed(starter)) return "the task that started it closed";
  return starter.backlogSince == null ? undefined : "the task that started it went back to the backlog";
}

/** Drops a program with its open parts, their work saved (`TaskIntake.dropTask`). */
type DropProgram = (programId: string, reason: string) => void;

/** Why the host's rules end this program, or undefined while they let it be. */
export function programEnds(
  { tasks, programRules }: Pick<CrewSupervisorOptions, "tasks" | "programRules">,
  programId: string,
): string | undefined {
  return programRules && starterGone(tasks.crewFilingOrigin(programId));
}

/** Whether a program may run: under the host's rules one whose starter is gone is dropped instead. */
export function mayRunProgram(
  options: Pick<CrewSupervisorOptions, "tasks" | "programRules">,
  programId: string,
  drop: DropProgram,
): boolean {
  const gone = programEnds(options, programId);
  if (gone) drop(programId, gone);
  return !gone;
}

/** Under the host's rules, ends a task's programs once it closed or went back to the backlog. */
export function endWithStarters(
  { tasks, programRules }: Pick<CrewSupervisorOptions, "tasks" | "programRules">,
  drop: DropProgram,
): () => void {
  if (!programRules) return () => {};
  const dropped = new Set<string>();
  // The listener must not write tasks, so what it hears is handled after the write.
  return tasks.onChange(({ taskIds }) =>
    queueMicrotask(() => {
      for (const id of taskIds) {
        const gone = starterGone(tasks.get(id));
        if (!gone) continue;
        for (const program of programsOf(tasks, id)) {
          if (TaskService.isClosed(program) || dropped.has(program.id)) continue;
          dropped.add(program.id);
          drop(program.id, gone);
        }
      }
    }),
  );
}

/**
 * The lanes that stand still with one the captain holds: the programs its
 * task started, and all their open parts; under a team lead its whole crew,
 * with their programs and parts.
 */
export function lanesUnder(tasks: TaskService, lane: string): string[] {
  const own = tasks.get(lane);
  const under = isLead(own)
    ? allUnder(tasks, lane)
    : (own?.shape?.program ? [own] : programsOf(tasks, lane)).flatMap((program) => [
        program,
        ...tasks.graph.descendants(program.id),
      ]);
  return under
    .filter((record) => record.id !== lane && !TaskService.isClosed(record))
    .map((record) => record.id);
}
