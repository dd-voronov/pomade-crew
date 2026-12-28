// The texts the pages show, built by the ported code from made-up inputs: what a Group Leader, a
// crewmate on a Quick fix or a Careful build, a reviewer and a crewmate planning are told, and the
// questions put to decision models. Each is built in the variant a real session gets: the Claude
// backend, a Group Leader on tools and a crewmate on commands, as Infinitary's release build serves
// them at the pin (`APP_TOOL_COMMANDS_SWITCH` in upstream `src/core/axi/appToolSwitch.ts`).

import { type AppToolWordsMode, withAppToolWords } from "../ported/core/axi/appToolWords.ts";
import { EVENT_SCREEN_QUESTION } from "../ported/core/decisions/eventScreen.ts";
import { mergeQuestion, readingQuestion } from "../ported/core/decisions/mergeQuestion.ts";
import { tagQuestion } from "../ported/core/decisions/tagQuestion.ts";
import * as intentBrief from "../ported/core/orchestrator/intentBrief.ts";
import { renderReviewBrief } from "../ported/core/orchestrator/reviewBrief.ts";
import { SEQUENCES_SEED } from "../ported/core/personal/sequencesSkill.ts";
import { buildCrewmateSystemPrompt, buildFirstmateSystemPrompt } from "../ported/core/pi/piResources.ts";
import { computerChoiceQuestions, signalQuestions, type ComputerChoiceComputer } from "../ported/core/placed/computerChoice.ts";
import { hoursEndAsk } from "../ported/core/placed/hoursEnd.ts";
import { FIRSTMATE_GUIDES } from "../ported/core/prompts/firstmateGuides.ts";
import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "../ported/core/prompts/firstmateSummary.ts";
import { buildClassifierPrompt, kindQuestionFor } from "../ported/core/routing/decisionKindClassifier.ts";

/** The backend every page's session runs on. */
export const PAGE_BACKEND = "claude";

/** The Group Leader's prompt: on Claude, served tools, with no list of commands. */
export function firstmatePrompt(): string {
  return withAppToolWords("tools", () => buildFirstmateSystemPrompt(PAGE_BACKEND));
}

export type GuideName = keyof typeof FIRSTMATE_GUIDES;

/** The guides, in the order the prompt's list of them names them. */
export function guidesInPromptOrder(): GuideName[] {
  const prompt = firstmatePrompt();
  const list = prompt.slice(prompt.indexOf("Yours: "));
  const at = (name: string): number => {
    const found = new RegExp(`(?<=Yours: |; | and )${name}(?= - | and )`).exec(list);
    if (!found) throw new Error(`the prompt does not name the guide ${name}`);
    return found.index;
  };
  return (Object.keys(FIRSTMATE_GUIDES) as GuideName[]).sort((a, b) => at(a) - at(b));
}

/** A guide as the Group Leader reads it, in its tools words. */
export function firstmateGuide(name: GuideName): string {
  return withAppToolWords("tools", () => FIRSTMATE_GUIDES[name]);
}

export const FIRSTMATE_SEQUENCES = SEQUENCES_SEED;
export const FIRSTMATE_SUMMARY = FIRSTMATE_SUMMARY_INSTRUCTIONS;

/** The made-up task the crewmate pages are about. */
const TASK = {
  key: "QL-12",
  project: "QuizLab",
  goal: "Keep the quiz timer running when the window loses focus.",
  userWords: "The quiz timer stops when I switch to another window. Fix it.",
};
const FILED_AT = Date.UTC(2026, 0, 5, 9, 30);
const ZONE = "Europe/Berlin";

/** A crewmate's prompt for a build at `rigor`, on Claude, on its own computer, in English. */
export function crewmatePrompt(rigor: "quick" | "reviewed", mode: AppToolWordsMode = "commands"): string {
  return withAppToolWords(mode, () =>
    buildCrewmateSystemPrompt(
      PAGE_BACKEND,
      `/Users/me/.crew/evidence/${TASK.key}`,
      `/Users/me/.crew/cards/${TASK.key}`,
      true,
      { delivery: "direct-pr", rigor },
      `/Users/me/.crew/temp/${TASK.key}`,
      undefined,
      false,
      undefined,
      undefined,
      undefined,
      false,
      undefined,
      "main",
      { tool: "WebSearch", loadsBy: "ToolSearch" },
    ),
  );
}

/** A crewmate's brief for a build at `rigor`: the intent, the rigor line, when it was filed. */
export function buildBrief(rigor: "quick" | "reviewed", mode: AppToolWordsMode = "commands"): string {
  return withAppToolWords(mode, () =>
    [
      intentBrief.renderIntentBrief({ goal: TASK.goal, userWords: TASK.userWords }, "direct-pr"),
      intentBrief.renderRigorSection(rigor),
      intentBrief.renderFiledAtLine(FILED_AT, ZONE),
    ].join("\n\n"),
  );
}

/** A reviewer's brief on the Careful build of the made-up task. */
export function reviewerBrief(mode: AppToolWordsMode = "commands"): string {
  return withAppToolWords(mode, () =>
    renderReviewBrief(
      { goal: `Review the change for "Keep the quiz timer running" and report findings.`, userWords: TASK.userWords },
      "direct-pr",
      {
        builderTitle: "Keep the quiz timer running",
        branch: "crew/ql-12-quiz-timer",
        headSha: "0123456789abcdef0123456789abcdef01234567",
        builderReport: "The timer now keeps running when the window loses focus; a test covers it.",
        changedFiles: ["src/quiz/timer.ts", "src/quiz/timer.test.ts"],
        captainCard: { title: "Keep the quiz timer running", body: "<p>The timer no longer stops when you switch windows.</p>" },
      },
    ),
  );
}

/** A crewmate's brief for a plan: read-only, standard rigor, an answer in the plan's shape. */
export function planBrief(mode: AppToolWordsMode = "commands"): string {
  return withAppToolWords(mode, () =>
    [
      intentBrief.renderIntentBrief(
        {
          goal: "Plan a timer for each QuizLab question.",
          userWords: "Can each question have its own timer? Plan it first.",
          constraints: [{ kind: "read-only" }],
        },
        "direct-pr",
      ),
      intentBrief.renderRigorSection("standard"),
      intentBrief.renderFiledAtLine(FILED_AT, ZONE),
      intentBrief.renderAnswerShapeSection(false, "plan"),
    ].join("\n\n"),
  );
}

/** One question to a decision model, as its words and the meaning of each answer. */
export type QuestionText = { readonly title: string; readonly instructions: string; readonly criteria: Readonly<Record<string, string>> };

/** A text a decision model reads beside a question, such as a classifier's prompt. */
export type QuestionSection = {
  readonly title: string;
  readonly about: string;
  readonly questions: readonly QuestionText[];
  readonly texts?: readonly { readonly title: string; readonly text: string }[];
};

const COMPUTERS: ComputerChoiceComputer[] = [
  { computerId: null, name: "Studio Mac", here: true, status: "room", roomFor: 2, continued: false, using: true },
  { computerId: "c-2", name: "Office mini", here: false, status: "busy", continued: true, model: "openai-codex/gpt-6" },
];
const DIRECTION = { id: "k-1", origin: "captain-turn", heard: { from: "turn" as const }, revision: 1, scope: "QuizLab", text: "Run QuizLab builds on the Office mini at night." };

function question(title: string, asked: { instructions: string; criteria: Record<string, string> }): QuestionText {
  return { title, instructions: asked.instructions, criteria: asked.criteria };
}

/** The questions the app puts to decision models, each with made-up facts where its words read them. */
export function decisionQuestions(): QuestionSection[] {
  const kindInput = { taskId: "t-12", title: "Add a quiz timer", goal: "A timer on every quiz", project: "QuizLab", userWords: "add a timer" };
  const hoursEnd = hoursEndAsk({
    on: "c-2",
    tasks: [{ taskId: "t-12", title: "Add a quiz timer", goal: "A timer on every quiz", project: "QuizLab", delivers: "change", directions: [DIRECTION.text] }],
    computers: [
      { computerId: null, name: "Studio Mac", here: true, using: false },
      { computerId: "c-2", name: "Office mini", here: false },
    ],
    directions: [DIRECTION.text],
    now: { at: Date.UTC(2026, 11, 9, 22, 30), zone: ZONE },
  });
  return [
    {
      title: "Does an event end a wait",
      about: "Asked when an event arrives for a task that waits for one: does this event end the wait.",
      questions: [question("The event screen", EVENT_SCREEN_QUESTION)],
    },
    {
      title: "Does a tag fit a task",
      about: "Asked for each of the captain's tags with a description, made up here as `frontend`.",
      questions: [question("The tag question", tagQuestion({ name: "frontend", description: "work on the quiz screens" }))],
    },
    {
      title: "What kind of work a task is",
      about: "Asked when a task starts, to route it: one question for a task that delivers an answer, one for a change, one when the deliverable is not known.",
      questions: (["answer", "change", undefined] as const).map((deliverable) =>
        question(`The kind question, deliverable ${deliverable ?? "unknown"}`, kindQuestionFor(deliverable)),
      ),
      texts: [{ title: "The classifier's prompt", text: buildClassifierPrompt(kindInput) }],
    },
    {
      title: "May a change merge",
      about: "Asked before a change merges on its own: what the captain's standing directions ask of it, and how one direction reads.",
      questions: [question("The merge question", mergeQuestion([DIRECTION])), question("Reading a direction", readingQuestion(DIRECTION))],
    },
    {
      title: "Which computer runs a task",
      about: "Asked when more than one computer could run a task, and to read the signals that pick one.",
      questions: [
        ...Object.entries(computerChoiceQuestions(COMPUTERS)).map(([name, asked]) => question(`Computer choice: ${name}`, asked)),
        ...Object.entries(signalQuestions(COMPUTERS, 1)).map(([name, asked]) => question(`Signals: ${name}`, asked)),
      ],
    },
    {
      title: "When a computer's hours end",
      about: "Asked when a computer's working hours end while it runs a task.",
      questions: Object.entries(hoursEnd.questions).map(([name, asked]) => question(`Hours end: ${name}`, asked)),
    },
  ];
}
