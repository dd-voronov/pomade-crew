import type { DecisionQuestion, DecisionState } from "../../../local/shared/decisions.ts";
import { servedDateTime } from "@shared/i18n/format";
import type { Deliverable } from "@shared/routingPolicy";
import { formatServedLocalTime, timeZoneFact } from "../prompts/timeZone";

/**
 * The computer question (INF-1729, direction A; docs/helper.md, "Which
 * computer a new task starts on"): when two or more computers can run a new
 * Automatic task, the decision model reads the person's standing directions
 * beside the task, its priority and each computer's facts, and picks where it
 * starts. The app keeps every hard fact - a named computer, whether a
 * computer can run the task, its reach and fresh room - and the ordinary
 * rules choose whenever the model is unsure, gives no answer or picks a
 * computer that can no longer take the task.
 *
 * Two shapes: two questions per computer, whether it can run the task and
 * what the directions say about running it there, which the app combines
 * with each computer's room (`cc16`, INF-10678), and the earlier two narrow
 * questions (`cc13`). Which answerer gets which is `QUESTION_FOR`, set from
 * the scored gate.
 */

/** One computer the task could start on, as the question describes it. */
export type ComputerChoiceComputer = {
  /** Null is this computer. */
  computerId: string | null;
  name: string;
  /** This computer: the one Crew's window runs on. */
  here: boolean;
  /** Room to start now, busy, or out of reach. */
  status: "room" | "busy" | "away";
  /** How many more tasks like this one it has room for now; absent when unread. */
  roomFor?: number;
  /** The best model it serves for this task, as `provider/model`. */
  model?: string;
  /**
   * It serves the best model any of these computers serves for this task;
   * false where another serves a better one (`model-preferred-elsewhere`).
   * Absent when unread, such as out of reach.
   */
  bestModel?: boolean;
  /** The plan or task this one continues ran here. */
  continued: boolean;
  /**
   * Whether someone is using it now, as its own reading says (a Mac or a
   * Windows PC); absent where it cannot tell, such as on Linux or an older
   * computer.
   */
  using?: boolean;
};

export type ComputerChoiceTask = {
  title: string;
  goal: string;
  delivers: Deliverable;
  /** The kind of work task classification sorted it into. */
  kind?: string;
  project: string;
  /** 0 urgent .. 3 low, as the task record keeps it. */
  priority?: number;
};

export type ComputerChoiceInput = {
  task: ComputerChoiceTask;
  /** The standing directions that apply to the task's project, everywhere ones included, each whole. */
  directions: readonly string[];
  computers: readonly ComputerChoiceComputer[];
  /** The wall clock and the person's time zone the signals read; absent, no time is sent. */
  now?: { at: number; zone: string };
};


/**
 * What the question may send of the directions: each goes whole or not at
 * all, so the model never reads half of one. Jev's request body is capped
 * at 64 KB; this leaves the rest of the question ample room.
 */
const DIRECTIONS_BUDGET_CHARS = 24_000;

const UNSURE = "unsure";

/**
 * The answer that no direction decides, as an option of its own: a native
 * decision model never sees the abstention, so without it a model with
 * nothing to follow still names a computer.
 */
export const NO_DIRECTION = "usual";

export const DELIVERS: Record<Deliverable, string> = {
  change:
    "a change to the project's code or files (a build, fix, chore or review headed for a pull request)",
  answer: "an answer or plan only; it changes no code",
  operation:
    "an operation such as merging, releasing or setting something up; it writes no new code",
};

function words(name: string): string[] {
  return (
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/['’]s\b/g, "")
      .match(/[a-z]+/g) ?? []
  );
}

/** 0 is a, 25 is z, 26 is aa: a number as letters, which an answer keeps. */
export function letters(n: number): string {
  return (n >= 26 ? letters(Math.floor(n / 26) - 1) : "") + String.fromCharCode(97 + (n % 26));
}

/**
 * A short id for each computer: the longest word of its name no other
 * computer's name has, so an answer reads `startmini` or `waitmacbook`.
 * Letters only, because a chat model's one-word answer is parsed as letters
 * (`parseOption`, docs/decision-models.md).
 */
export function shortNames(computers: readonly Pick<ComputerChoiceComputer, "name">[]): string[] {
  const used = new Set<string>();
  return computers.map((computer, index) => {
    const others = new Set(
      computers.flatMap((other, at) => (at === index ? [] : words(other.name))),
    );
    const base = words(computer.name)
      .filter((word) => !others.has(word) && !used.has(word))
      .reduce<string | undefined>(
        (best, word) => (word.length > (best?.length ?? 0) ? word : best),
        undefined,
      );
    let id = base ?? "computer";
    for (let n = 0; used.has(id); n += 1) id = `computer${letters(n)}`;
    used.add(id);
    return id;
  });
}

type Option = { id: string; computerId: string | null; meaning: string };

/**
 * The computers the first question may name: each one, whatever its room,
 * since it asks where the task belongs, not where it can start now.
 */
export function computerChoiceOptions(computers: readonly ComputerChoiceComputer[]): Option[] {
  const names = shortNames(computers);
  return computers.map((computer, index) => ({
    id: `on${names[index] as string}`,
    computerId: computer.computerId,
    meaning: `This task belongs on ${computer.name}: its own words need ${computer.name}, or the standing directions send this kind of work to ${computer.name} first.`,
  }));
}

export const COMPUTER_QUESTION_VERSION = "cc13";

const WHICH_KIND =
  "Read task_delivers and task_title to tell what kind of work this task is; reviewing code headed for a pull request is code work.";
const OWN_WORDS =
  'A task whose task_title or task_goal says it must run on one particular computer, because it works with files, settings, logs or programs on that computer or says "on this MacBook" or "on the Mac mini", belongs on that computer whatever the directions say. "This computer", "this Mac", "my Downloads" or "my desktop" mean the computer Crew\'s window runs on. A name may be shortened.';

/** What the second question's answers do once the first named a computer. */
const IF_NOT_NOW = { anyway: "anyway", wait: "wait", other: "other" } as const;

/**
 * The questions, asked together: which computer the task belongs on, and,
 * when any computer cannot start it now, what the directions say for that
 * case. Two narrow questions, because a native decision model judged both at
 * once leaned to whichever computer had room.
 */
export function computerChoiceQuestions(
  computers: readonly ComputerChoiceComputer[],
): Record<string, DecisionQuestion> {
  const where: DecisionQuestion = {
    type: "choice",
    version: COMPUTER_QUESTION_VERSION,
    instructions: [
      "An app runs a person's AI tasks on one of their computers. A new task is about to start. Name the computer this task belongs on, whether or not that computer is busy or out of reach right now.",
      `1. ${OWN_WORDS}`,
      `2. Otherwise find the standing direction that says which computer runs this kind of work, and name the computer it sends this kind of work to first. ${WHICH_KIND}`,
      "3. Answer usual only when no direction says which computer runs this kind of work. A computer being busy or out of reach right now never makes the answer usual: this question asks where the task belongs, and another question handles a computer that cannot start it now. Directions about anything other than which computer runs work do not decide this.",
    ].join("\n"),
    criteria: {
      ...Object.fromEntries(
        computerChoiceOptions(computers).map((option) => [option.id, option.meaning]),
      ),
      [NO_DIRECTION]:
        "No standing direction says which computer runs this kind of task, and the task's own words need no particular computer, so the app's usual rules choose.",
      [UNSURE]: "The facts given do not make the answer clear.",
    },
    abstain: UNSURE,
  };
  if (computers.every((computer) => computer.status === "room")) return { computer: where };
  const notNow: DecisionQuestion = {
    type: "choice",
    version: COMPUTER_QUESTION_VERSION,
    instructions: [
      "An app runs a person's AI tasks on one of their computers. A new task is about to start.",
      `First find the computer this task belongs on. ${OWN_WORDS} Otherwise it is the computer the standing directions send this kind of work to first. ${WHICH_KIND}`,
      "Then answer what should happen to this task when that computer is busy or out of reach.",
      "A direction that says to use a computer for this kind of work even when it is busy, or never to use another computer for it, means keep it on that computer, also while it is out of reach. A direction that allows another computer when the first is busy or cannot take the work also allows it while the first is out of reach. Directions about anything other than which computer runs work do not decide this.",
    ].join("\n"),
    criteria: {
      [IF_NOT_NOW.anyway]:
        "Keep it on that computer: the task's own words need that computer, or the directions say to use it for this kind of work even when it is busy, or never to use another computer for it.",
      [IF_NOT_NOW.wait]: "Wait for that computer: the directions say to wait until it has room.",
      [IF_NOT_NOW.other]:
        "Use another computer: the directions allow another computer for this kind of work when the first is busy or cannot take it.",
      [NO_DIRECTION]:
        "No standing direction says which computer runs this kind of task, and the task's own words need no particular computer.",
      [UNSURE]: "The facts given do not make the answer clear.",
    },
    abstain: UNSURE,
  };
  return { computer: where, ifNotNow: notNow };
}


/**
 * `cc17` (INF-14670's part directions-hours): the `cc16` signals read the
 * local time and whether someone is using each computer, answer not now for
 * a computer a direction allows only at other hours or while nobody uses it,
 * name the direction that decided, and say whether the answer depends on the
 * clock or on someone using a computer. `cc18` (INF-14796) answers avoid for
 * every computer but the one a plain "run X on Y" sends the work to: read as
 * none, another computer with room would start the task while Y is busy.
 */
export const SIGNALS_VERSION = "cc18";

/**
 * What the signals work out before answering: a chat model answering in one
 * word each misreads ranges past midnight and weekdays too often, and
 * starting work outside a direction's hours is the costly miss.
 */
// i18n-exempt: served only to the decision model, never shown to a person
export const SIGNALS_WORKING =
  "name each standing direction that says which computer runs work or when, say whether local_clock falls inside the hours and days it gives and whether each computer it names is in use, and what that means for each computer now.";

const CAN = { yes: "yes", only: "only", no: "no" } as const;
const DIRECTS = { use: "use", avoid: "avoid", notNow: "notnow", none: "none" } as const;
/** What a signals answer depends on besides the task and the directions. */
const DEPENDS = { clock: "clock", someone: "someone", both: "both", neither: "neither" } as const;

/** The option naming the `index`th direction sent: `directiona`, `directionb` and on. */
export function directionOption(index: number): string {
  return `direction${letters(index)}`;
}

/**
 * The signals: two questions per computer - can it run this task, from the
 * task's own words, and what do the standing directions say about running
 * it there now - which the host combines with each computer's room, then
 * which direction decided and whether the answers depend on the time or on
 * someone using a computer. `directions` is how many directions the facts
 * list, each named by its option.
 */
export function signalQuestions(
  computers: readonly ComputerChoiceComputer[],
  directions = 0,
): Record<string, DecisionQuestion> {
  const names = shortNames(computers);
  const out: Record<string, DecisionQuestion> = {};
  computers.forEach((computer, index) => {
    const id = names[index] as string;
    const name = computer.name;
    // i18n-exempt: served only to the decision model, never shown to a person
    out[`can${id}`] = {
      type: "choice",
      version: SIGNALS_VERSION,
      instructions: [
        "An app runs a person's AI tasks on one of their computers. A new task is about to start.",
        `Answer whether ${name} is capable of running this task, from the task's own words alone.`,
        "Decide whether the task can run there by looking at whether the task requires a specific OS, architecture, or capability, and whether the task requires files or secrets or direct interactions from the user on a certain computer.",
        "Most tasks can run on any of the person's computers: answer yes unless the task's own words rule this one out.",
        `Answer only when the task's own words need ${name} itself: they say to run it on ${name}, or work with files, settings, logs or programs on it. Being the only computer listed is no reason to answer only.`,
        "Answer no only when its words say to run it on a different computer, or need a system or capability this one lacks.",
        "Standing directions, the time, and whether a computer is busy, in use or out of reach do not matter here.",
      ].join("\n"),
      criteria: {
        [CAN.yes]: `${name} is capable of running this task.`,
        [CAN.only]: `The task's own words need ${name} itself, so it must run there.`,
        [CAN.no]: `${name} is not capable of running this task.`,
        [UNSURE]: "From available information it's unclear whether the computer can run this task.",
      },
      abstain: UNSURE,
    };
    // i18n-exempt: served only to the decision model, never shown to a person
    out[`dir${id}`] = {
      type: "choice",
      version: SIGNALS_VERSION,
      instructions: [
        "An app runs a person's AI tasks on one of their computers. A new task is about to start.",
        `Answer what the standing directions say about running this task on ${name} now.`,
        "Find the directions that say which computer runs work, or when, and the sentences in them that cover this task. Read task_delivers and task_title to see how they match, and project: a direction about another project's work does not cover this task.",
        "Read local_time and local_clock, the weekday and the 24-hour time, and each computer's line, which says whether someone is using it now. Work out whether local_clock falls inside the hours and days each direction gives: a range such as 9 PM to 7 AM runs past midnight, so 23:30 and 03:00 fall inside it and 14:00 does not.",
        `When a direction keeps work off ${name} at some hours or days, or while someone uses it, answer notnow when local_time or the line falls there, even where the direction also lets ${name} help when another computer is busy; outside those times answer as the rest of the direction says.`,
        `Answer avoid only when the directions keep this task off ${name} at every time. A direction that sends this kind of work to another computer, such as "run all billing work on the Studio iMac", does keep it off ${name}, unless it also lets other computers take that work, at some hours or when that computer is busy, or only prefers that computer, with words such as prefer, first, usually or ideally.`,
        "A computer the directions allow, at this time, only when another computer is busy or cannot run the task counts as none.",
        "Directions about anything other than which computer runs work, or when, do not decide this.",
      ].join("\n"),
      criteria: {
        [DIRECTS.use]: `Standing directions suggest this task should be sent to ${name}.`,
        [DIRECTS.avoid]: `Standing directions keep this task off ${name} at every time, or send this kind of work to another computer and let no other computer take it.`,
        [DIRECTS.notNow]: `Standing directions keep this task off ${name} now, but allow it at other hours or days, or while nobody is using it.`,
        [DIRECTS.none]: `Standing directions do not specify whether this task should run on ${name} or not, or allow ${name} only when another computer is busy or cannot run it.`,
        [UNSURE]: "The facts given do not make the answer clear.",
      },
      abstain: UNSURE,
    };
  });
  // i18n-exempt: served only to the decision model, never shown to a person
  out.because = {
    type: "choice",
    version: SIGNALS_VERSION,
    instructions: [
      "An app runs a person's AI tasks on one of their computers. A new task is about to start.",
      "Name the one standing direction that most decides which computer this task may run on now, or when. Each direction in standing_directions starts with its name.",
      "Answer none when no direction says which computer runs this kind of work, or when.",
    ].join("\n"),
    criteria: {
      ...Object.fromEntries(
        Array.from({ length: directions }, (_, index) => [
          directionOption(index),
          `The direction named ${directionOption(index)} decides it.`,
        ]),
      ),
      none: "No direction says which computer runs this kind of work, or when.",
      [UNSURE]: "The facts given do not make the answer clear.",
    },
    abstain: UNSURE,
  };
  // i18n-exempt: served only to the decision model, never shown to a person
  out.when = {
    type: "choice",
    version: SIGNALS_VERSION,
    instructions: [
      "An app runs a person's AI tasks on one of their computers. A new task is about to start, or waits to start.",
      "Answer whether what the standing directions say about where this task may run would change with the time of day or the day of the week, with whether someone is using a computer, with both, or with neither.",
    ].join("\n"),
    criteria: {
      [DEPENDS.clock]:
        "A direction that covers this task names hours, days or a time of day, and nothing about someone using a computer.",
      [DEPENDS.someone]:
        "A direction that covers this task depends on whether someone is using a computer, and none names hours or days.",
      [DEPENDS.both]: "Directions that cover this task depend on both.",
      [DEPENDS.neither]:
        "No direction that covers this task depends on the time or on someone using a computer.",
      [UNSURE]: "The facts given do not make the answer clear.",
    },
    abstain: UNSURE,
  };
  return out;
}


/** One computer as a question reads it. */
// i18n-exempt: served only to the decision model, never shown to a person
function computerLine(computer: ComputerChoiceComputer, version: QuestionVersion): string {
  const where = computer.here
    ? "this computer, the one Crew's window runs on"
    : "another computer of the person's";
  // The signals read room themselves, so their questions see no room or load.
  // i18n-exempt: served only to the decision model, never shown to a person
  if (version === SIGNALS_VERSION)
    return `${computer.name} (${where}); ${
      computer.using === undefined
        ? "whether someone is using it now is unknown"
        : computer.using
          ? "someone is using it now"
          : "nobody is using it now"
    }`;
  const status =
    computer.status === "away"
      ? "out of reach now"
      : computer.status === "busy"
        ? "busy: no room for this task now"
        : `has room${computer.roomFor !== undefined ? ` for about ${computer.roomFor} more task${computer.roomFor === 1 ? "" : "s"} like this` : ""}`;
  return [
    `${computer.name} (${where})`,
    status,
    ...(computer.model ? [`best model here ${computer.model}`] : []),
    ...(computer.continued ? ["the work this task continues ran here"] : []),
  ].join("; ");
}

// i18n-exempt: served only to the decision model, never shown to a person
const PRIORITY_WORDS = ["urgent (P0)", "high (P1)", "normal (P2)", "low (P3)"] as const;

/** A task's priority as the question reads it; a number outside 0..3 is the nearest end. */
export function priorityWords(priority: number): string {
  return PRIORITY_WORDS[Math.min(3, Math.max(0, Math.round(priority)))] as string;
}

/**
 * The weekday and the 24-hour clock at `at` in `zone`, such as "Wednesday
 * 23:30": a model compares a range that runs past midnight, such as 9 PM to
 * 7 AM, more surely against a 24-hour time than against "11:30 PM".
 */
export function clockFact(at: number, zone: string): string {
  try {
    return servedDateTime(at, {
      timeZone: zone,
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).replace(",", "");
  } catch {
    return new Date(at).toISOString().slice(11, 16);
  }
}

export function directionsThatFit(directions: readonly string[]): {
  kept: string[];
  leftOut: number;
} {
  const kept: string[] = [];
  let used = 0;
  for (const direction of directions) {
    if (used + direction.length > DIRECTIONS_BUDGET_CHARS) continue;
    kept.push(direction);
    used += direction.length;
  }
  return { kept, leftOut: directions.length - kept.length };
}

export type QuestionVersion = typeof COMPUTER_QUESTION_VERSION | typeof SIGNALS_VERSION;

/** The facts a question version reads: `cc13` gets no priority, as it was scored. */
export function computerChoiceState(
  input: ComputerChoiceInput,
  version: QuestionVersion,
): DecisionState {
  const { kept, leftOut } = directionsThatFit(input.directions);
  return {
    facts: {
      task_title: input.task.title,
      task_goal: input.task.goal,
      task_delivers: DELIVERS[input.task.delivers],
      ...(input.task.kind ? { task_kind: input.task.kind } : {}),
      ...(version !== COMPUTER_QUESTION_VERSION && input.task.priority !== undefined
        ? { task_priority: priorityWords(input.task.priority) }
        : {}),
      project: input.task.project,
      // The signals name the direction that decided, so each carries its option's name.
      standing_directions: kept.length
        ? kept
            .map((text, index) =>
              version === SIGNALS_VERSION ? `- ${directionOption(index)}: ${text}` : `- ${text}`,
            )
            .join("\n")
        : "None.",
      ...(leftOut ? { directions_left_out: leftOut } : {}),
      ...(version === SIGNALS_VERSION && input.now
        ? {
            local_time: formatServedLocalTime(input.now.at, input.now.zone),
            local_clock: clockFact(input.now.at, input.now.zone),
            time_zone: timeZoneFact(input.now.at, input.now.zone),
          }
        : {}),
      ...Object.fromEntries(
        input.computers.map((computer, index) => [
          `computer_${index + 1}`,
          computerLine(computer, version),
        ]),
      ),
    },
  };
}

