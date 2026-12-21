import type { DecisionQuestion, DecisionState } from "../../../local/shared/decisions.ts";
import type { Deliverable } from "@shared/routingPolicy";
import { formatServedLocalTime, timeZoneFact } from "../prompts/timeZone";
import {
  clockFact,
  DELIVERS,
  directionOption,
  directionsThatFit,
  letters,
  shortNames,
} from "./computerChoice";

/**
 * Work already on a computer when the standing directions stop allowing it
 * there (INF-14670's piece 3; docs/helper.md, "When the hours in a direction
 * end"). A started Automatic task whose computer question depended on the
 * time or on someone using a computer is asked about again once per local
 * quarter hour, every such task on one computer in one call. When its
 * answer keeps it off the computer it runs on, at a safe pause it moves to
 * a computer the directions allow, or pauses there until one may; a
 * direction may say it finishes there, moves or pauses instead.
 */

/** One task running on the computer asked about. */
export type HoursEndTask = {
  taskId: string;
  title: string;
  goal: string;
  delivers: Deliverable;
  project: string;
  /** The standing directions that apply to its project's work, each whole. */
  directions: readonly string[];
};

/** One of the person's computers, as the question names it. */
export type HoursEndComputer = {
  /** Null is the first mate's own computer. */
  computerId: string | null;
  name: string;
  here: boolean;
  /** Whether someone is using it now, where it can tell. */
  using?: boolean;
};

export type HoursEndInput = {
  /** The computer the tasks run on. */
  on: string | null;
  tasks: readonly HoursEndTask[];
  /** Every computer of the person's that runs work, the one they run on included. */
  computers: readonly HoursEndComputer[];
  directions: readonly string[];
  now: { at: number; zone: string };
};


export const HOURS_END_VERSION = "he2";
const GOAL_CHARS = 600;
const UNSURE = "unsure";
const STAY = {
  own: "own",
  use: "use",
  none: "none",
  notNow: "notnow",
  avoid: "avoid",
} as const;
const THEN = { move: "move", pause: "pause", finish: "finish", none: "none" } as const;

/** The letter each task is asked under: `a`, `b` and on. */
function taskLetter(index: number): string {
  return letters(index);
}

// i18n-exempt: served only to the decision model, never shown to a person
const NO_DIRECTIONS = "None.";
// i18n-exempt: served only to the decision model, never shown to a person
const OPENING =
  "An app runs a person's AI tasks on their computers. These tasks are already running on one computer, listed under runs_on, each as task_<letter>.";
// i18n-exempt: served only to the decision model, never shown to a person
const READ_HOURS =
  "Read only the directions the task's directions line names: the others apply to other projects' work. Among them, find the ones that say which computer runs work, or when, and the sentences in them that cover this task: read its title, what it delivers and its project. Read local_time and local_clock, the weekday and the 24-hour time, and each computer's line, which says whether someone is using it now. Work out whether local_clock falls inside the hours and days each direction gives: a range such as 9 PM to 7 AM runs past midnight, so 23:30 and 03:00 fall inside it and 14:00 does not.";

/** The facts and questions of one computer's call. */
export function hoursEndAsk(input: HoursEndInput): {
  state: DecisionState;
  questions: Record<string, DecisionQuestion>;
  directions: string[];
} {
  const { kept, leftOut } = directionsThatFit(input.directions);
  const here = input.computers.find((computer) => computer.computerId === input.on);
  // i18n-exempt: served only to the decision model, never shown to a person
  const onName = here?.name ?? "this computer";
  const others = input.computers.filter((computer) => computer.computerId !== input.on);
  const names = shortNames(others);
  const facts: DecisionState["facts"] = {
    standing_directions: kept.length
      ? kept.map((text, index) => `- ${directionOption(index)}: ${text}`).join("\n")
      : NO_DIRECTIONS,
    ...(leftOut ? { directions_left_out: leftOut } : {}),
    local_time: formatServedLocalTime(input.now.at, input.now.zone),
    local_clock: clockFact(input.now.at, input.now.zone),
    time_zone: timeZoneFact(input.now.at, input.now.zone),
    runs_on: computerLine(here ?? { computerId: input.on, name: onName, here: false }),
    ...Object.fromEntries(
      others.map((computer, index) => [`computer_${index + 1}`, computerLine(computer)]),
    ),
    ...Object.fromEntries(
      input.tasks.map((task, index) => [
        `task_${taskLetter(index)}`,
        [
          `title: ${task.title}`,
          `goal: ${[...task.goal].slice(0, GOAL_CHARS).join("")}`,
          `delivers: ${DELIVERS[task.delivers]}`,
          `project: ${task.project}`,
          `directions: ${appliesTo(task, kept)}`,
        ].join("\n"),
      ]),
    ),
  };
  const questions: Record<string, DecisionQuestion> = {};
  input.tasks.forEach((_, index) => {
    const t = taskLetter(index);
    // i18n-exempt: served only to the decision model, never shown to a person
    questions[`stay_${t}`] = {
      type: "choice",
      version: HOURS_END_VERSION,
      instructions: [
        OPENING,
        `Answer what the standing directions say about task_${t} running on ${onName} now.`,
        READ_HOURS,
        `When a direction keeps such work off ${onName} at some hours or days, or while someone uses it, answer notnow when local_time or the line falls there; outside those times answer as the rest of the direction says.`,
        `Answer own only when task_${t}'s own title or goal needs ${onName} itself: it says to run on ${onName}, or works with files, settings, logs or programs on it.`,
        `Answer avoid only when the directions keep this task off ${onName} at every time.`,
        "Directions about anything other than which computer runs work, or when, do not decide this.",
      ].join("\n"),
      criteria: {
        [STAY.own]: `task_${t}'s own words need ${onName} itself, so it stays there whatever the directions say.`,
        [STAY.use]: `Standing directions send this kind of work to ${onName} now.`,
        [STAY.none]: `Standing directions allow it on ${onName} now, or say nothing of it.`,
        [STAY.notNow]: `Standing directions keep this task off ${onName} now, but allow it at other hours or days, or while nobody is using it.`,
        [STAY.avoid]: `Standing directions keep this task off ${onName} at every time.`,
        [UNSURE]: "The facts given do not make the answer clear.",
      },
      abstain: UNSURE,
    };
    others.forEach((computer, at) => {
      // i18n-exempt: served only to the decision model, never shown to a person
      questions[`dir_${t}_${names[at] as string}`] = {
        type: "choice",
        version: HOURS_END_VERSION,
        instructions: [
          OPENING,
          `Answer what the standing directions say about task_${t} running on ${computer.name} now, if it moved there.`,
          READ_HOURS,
          `When a direction keeps such work off ${computer.name} at some hours or days, or while someone uses it, answer notnow when local_time or the line falls there.`,
          `Answer avoid only when the directions keep this task off ${computer.name} at every time.`,
          "Directions about anything other than which computer runs work, or when, do not decide this.",
        ].join("\n"),
        criteria: {
          use: `Standing directions send this kind of work to ${computer.name} now.`,
          avoid: `Standing directions keep this task off ${computer.name} at every time.`,
          notnow: `Standing directions keep this task off ${computer.name} now, but allow it at other hours or days, or while nobody is using it.`,
          none: `Standing directions allow it on ${computer.name} now, or say nothing of it.`,
          [UNSURE]: "The facts given do not make the answer clear.",
        },
        abstain: UNSURE,
      };
    });
    // i18n-exempt: served only to the decision model, never shown to a person
    questions[`then_${t}`] = {
      type: "choice",
      version: HOURS_END_VERSION,
      instructions: [
        OPENING,
        `When the standing directions stop allowing the computer a task already runs on, the app moves it to a computer they allow at its turn's end, or pauses it there until one may.`,
        `Answer what the standing directions say work like task_${t}, already running on ${onName}, should do then.`,
      ].join("\n"),
      criteria: {
        [THEN.move]:
          "A direction says such work moves to another computer once this one is no longer allowed.",
        [THEN.pause]:
          "A direction says such work pauses or stops until it is allowed again, and never moves.",
        [THEN.finish]:
          "A direction says work already running there may finish there, or only new work is kept off.",
        [THEN.none]: "No direction says what work already running there should do.",
        [UNSURE]: "The facts given do not make the answer clear.",
      },
      abstain: UNSURE,
    };
    // i18n-exempt: served only to the decision model, never shown to a person
    questions[`because_${t}`] = {
      type: "choice",
      version: HOURS_END_VERSION,
      instructions: [
        OPENING,
        `Name the one standing direction that most decides which computer task_${t} may run on now, or when, among those task_${t}'s directions line names. Each direction in standing_directions starts with its name.`,
        "Answer none when no direction says which computer runs this kind of work, or when.",
      ].join("\n"),
      criteria: {
        ...Object.fromEntries(
          kept.map((_, at) => [
            directionOption(at),
            `The direction named ${directionOption(at)} decides it.`,
          ]),
        ),
        none: "No direction says which computer runs this kind of work, or when.",
        [UNSURE]: "The facts given do not make the answer clear.",
      },
      abstain: UNSURE,
    };
  });
  return { state: { facts }, questions, directions: kept };
}

/** The names of the directions sent that apply to a task's project, or none. */
function appliesTo(task: HoursEndTask, sent: readonly string[]): string {
  const names = sent.flatMap((text, at) =>
    task.directions.includes(text) ? [directionOption(at)] : [],
  );
  // i18n-exempt: served only to the decision model, never shown to a person
  return names.length ? names.join(", ") : "none";
}

function computerLine(computer: HoursEndComputer): string {
  // i18n-exempt: served only to the decision model, never shown to a person
  const here = "the computer Crew's window runs on";
  // i18n-exempt: served only to the decision model, never shown to a person
  const away = "another computer of the person's";
  // i18n-exempt: served only to the decision model, never shown to a person
  const unknown = "whether someone is using it now is unknown";
  // i18n-exempt: served only to the decision model, never shown to a person
  const used = "someone is using it now";
  // i18n-exempt: served only to the decision model, never shown to a person
  const idle = "nobody is using it now";
  const presence = computer.using === undefined ? unknown : computer.using ? used : idle;
  return `${computer.name} (${computer.here ? here : away}); ${presence}`;
}


// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 535
  hoursEndWorking: () =>
          "name each standing direction that says which computer runs work or when, say whether local_clock falls inside the hours and days it gives and whether each computer it names is in use, and what that means for each task now.",
};
