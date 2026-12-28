// The index entries of the messages worded outside the wakes, each rendered with made-up facts.
// Word fragments that only build a message (a host's or an approver's name, a repair task's title)
// are indexed through the messages that read them.

import {
  FLEET_STARTED_ANSWER_WORDS,
  FLEET_STARTED_CHANGE_WORDS,
  FLEET_STARTED_OPERATION_WORDS,
} from "../ported/core/orchestrator/crewStartedWords.ts";
import { heldMergeWords } from "../ported/core/orchestrator/heldMergeWake.ts";
import { NEW_MERGE_OFFER } from "../ported/core/orchestrator/mergeIssuerWords.ts";
import { openLimitWords, refusedOpenWords } from "../ported/core/orchestrator/openRefusalWords.ts";
import {
  critiqueFindingsWords,
  renderPlanCritiqueBrief,
} from "../ported/core/orchestrator/planCritiqueWords.ts";
import { implausibleReport } from "../ported/core/orchestrator/reportPlausibility.ts";
import {
  decisionDropRefusal,
  discardedText,
  folderMissingText,
  folderNotUpdatedText,
  pullLeftOpenText,
  unlandedWorkText,
} from "../ported/core/orchestrator/settleWords.ts";
import { hostWords } from "../ported/core/orchestrator/storyHostWords.ts";
import { tagSuggestionNote } from "../ported/core/orchestrator/tagSuggestionNote.ts";
import { unknownRepoRefusal } from "../ported/core/orchestrator/unknownRepoRefusal.ts";
import { waitingWords } from "../ported/core/orchestrator/waitingWords.ts";
import {
  CAPTAIN_FILES_MISSING,
  CAPTAIN_WORDS_FROM_THE_COMMAND,
  FEEDBACK_REQUEST_NOTE,
  FILES_LEFT_OUT,
  FILES_NOT_ARRIVED,
  GUIDANCE_MARK_WORDS,
  PROVIDER_FAILED_RETRY_LINE,
  RESTART_REPLAY_NOTE,
  keptReportNote,
  spokenOnACallNote,
} from "../ported/core/orchestrator/wakes.ts";
import type { WordEntry } from "./types.ts";

const WAKES = "core/orchestrator/wakes.ts";
const SETTLE = "core/orchestrator/settleWords.ts";
const STARTED = "core/orchestrator/crewStartedWords.ts";
const OPEN = "core/orchestrator/openRefusalWords.ts";
const CRITIQUE = "core/orchestrator/planCritiqueWords.ts";

/** A registry of made-up repositories, for the unknown repo refusal. */
const REPOS = {
  get: () => undefined,
  list: () => [
    { id: "repo-quizlab", name: "quizlab" },
    { id: "repo-notes", name: "notes" },
  ],
  projectOf: (repoId: string) =>
    repoId === "repo-quizlab" ? { key: "QL", name: "QuizLab" } : undefined,
};

const OPEN_REFUSAL = {
  branchThere: true,
  canPush: false,
  open: { login: "nora", project: "quizlab/quizlab", pulls: 3, drafts: 1 },
};

const FINDING = {
  id: "f1",
  seriousness: "serious",
  where: "Step 2",
  sentence: "The plan migrates the quiz table before the export runs.",
  instead: "Run the export first, then migrate.",
  way: "change-plan",
  evidence: "The export reads the old columns.",
} as const;

const TAGS = {
  projectId: "proj-1",
  key: "QL",
  name: "QuizLab",
  reaches: { open: 4, week: 6, all: 20 },
};

export const WORD_ENTRIES: readonly WordEntry[] = [
  {
    name: "waitingWords",
    module: "core/orchestrator/waitingWords.ts",
    receiver: "first mate",
    occasion: "The first mate reads a task whose crewmate still has messages waiting for delivery.",
    step: 8,
    render: () => [
      waitingWords([
        { id: 7, ageMs: 180_000, state: "queued", attempts: 0, excerpt: "Add the quiz timer" },
      ]),
      waitingWords([
        { id: 8, ageMs: 60_000, state: "handed", attempts: 1, excerpt: "Fix the score" },
        { id: 9, ageMs: 30_000, state: "tried", attempts: 2, excerpt: "Rename the tab" },
      ]),
    ],
  },
  {
    name: "discardedText",
    module: SETTLE,
    receiver: "first mate",
    occasion: "The first mate's discard closed a task.",
    step: 4,
    render: () => [discardedText(), discardedText("Its pull request #12 was closed.")],
  },
  {
    name: "decisionDropRefusal",
    module: SETTLE,
    receiver: "first mate",
    occasion: "The first mate asked to drop a task that is a decision, not crew work.",
    step: "none",
    render: () => decisionDropRefusal("QL-12"),
  },
  {
    name: "unlandedWorkText",
    module: SETTLE,
    receiver: "first mate",
    occasion: "The first mate's discard was refused over work that never merged.",
    step: 4,
    render: () => [
      unlandedWorkText(
        { key: "QL-12", title: "Add a quiz timer" },
        { dirty: true, unlandedCommits: 2 },
        "merge-pr",
      ),
      unlandedWorkText(
        { key: "QL-12", title: "Add a quiz timer" },
        { dirty: false, unlandedCommits: 1 },
        undefined,
      ),
    ],
  },
  {
    name: "folderNotUpdatedText",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge went through, but the host could not bring the project's folder up to date.",
    step: 9,
    render: () => [
      folderNotUpdatedText("dirty", { key: "QL-13", filed: true }),
      folderNotUpdatedText("diverged", undefined),
    ],
  },
  {
    name: "folderMissingText",
    module: SETTLE,
    receiver: "first mate",
    occasion: "Work was refused because the project's folder is missing.",
    step: 4,
    render: () => [
      folderMissingText("/Users/me/quizlab", "start", { key: "QL-13", filed: false }),
      folderMissingText("/Users/me/quizlab", "land", undefined),
    ],
  },
  {
    name: "pullLeftOpenText",
    module: SETTLE,
    receiver: "first mate",
    occasion: "An abandoned task's pull request could not be closed, so the host filed a task to close it.",
    step: 9,
    render: () => [
      pullLeftOpenText({ key: "QL-14", filed: true }),
      pullLeftOpenText({ key: "QL-14", filed: false }),
    ],
  },
  {
    name: "NEW_MERGE_OFFER",
    module: "core/orchestrator/mergeIssuerWords.ts",
    receiver: "first mate or crewmate",
    occasion: "A merge approval no longer covers the task's newest commit.",
    step: 9,
    render: () => NEW_MERGE_OFFER,
  },
  {
    name: "critiqueFindingsWords",
    module: CRITIQUE,
    receiver: "crewmate",
    occasion: "The critic of a plan card returned its verdict to the plan's planner.",
    step: "none",
    render: () => [
      critiqueFindingsWords({
        cardId: "card-1",
        earlier: false,
        verdict: "findings",
        findings: [FINDING],
      }),
      critiqueFindingsWords({
        model: "model-a",
        cardId: "card-1",
        earlier: true,
        verdict: "clear",
        findings: [],
      }),
    ],
  },
  {
    name: "renderPlanCritiqueBrief",
    module: CRITIQUE,
    receiver: "crewmate",
    occasion: "The captain pressed Critique on a plan card, which starts a critic.",
    step: "none",
    render: () =>
      renderPlanCritiqueBrief({
        planTitle: "Quiz timer",
        goal: "Each quiz shows a countdown.",
        userWords: "Add a timer to quizzes.",
        pressWords: "Is step 2 safe?",
        thread: ["Nora: looks good"],
        card: { file: "plan-card.md" },
        plannerReport: "The plan has three steps.",
        plannerKey: "QL-12",
      }),
  },
  {
    name: "hostWords",
    module: "core/orchestrator/storyHostWords.ts",
    receiver: "first mate",
    occasion: "A message names the project's host and its kind of change.",
    step: 9,
    render: () => [
      ...Object.values(hostWords({ kind: "github", place: "GitHub" })),
      ...Object.values(hostWords({ kind: "git", place: null })),
    ],
  },
  {
    name: "FLEET_STARTED_CHANGE_WORDS",
    module: STARTED,
    receiver: "crewmate",
    occasion: "The crew started a change the captain did not ask for.",
    step: 4,
    render: () => FLEET_STARTED_CHANGE_WORDS,
  },
  {
    name: "FLEET_STARTED_OPERATION_WORDS",
    module: STARTED,
    receiver: "crewmate",
    occasion: "The crew started an operation the captain did not ask for.",
    step: 4,
    render: () => FLEET_STARTED_OPERATION_WORDS,
  },
  {
    name: "FLEET_STARTED_ANSWER_WORDS",
    module: STARTED,
    receiver: "crewmate",
    occasion: "The crew started a question the captain did not ask.",
    step: 4,
    render: () => FLEET_STARTED_ANSWER_WORDS,
  },
  {
    name: "openLimitWords",
    module: OPEN,
    receiver: "crewmate",
    occasion: "The host refused to open a pull request for an account at its open pull request limit.",
    step: 9,
    render: () => openLimitWords("GitHub", "validation failed", OPEN_REFUSAL) ?? "",
  },
  {
    name: "refusedOpenWords",
    module: OPEN,
    receiver: "crewmate",
    occasion: "The host refused to open a pull request.",
    step: 9,
    render: () => [
      refusedOpenWords("GitHub", "validation failed", { branchThere: true }),
      refusedOpenWords("GitHub", "no branch", { branchThere: false }),
      refusedOpenWords("GitHub", "no answer", undefined),
    ],
  },
  {
    name: "tagSuggestionNote",
    module: "core/orchestrator/tagSuggestionNote.ts",
    receiver: "first mate",
    occasion: "The captain pressed Suggest tags for a project.",
    step: "none",
    render: () => [
      tagSuggestionNote({ ...TAGS, auto: true, answerer: "model-a" }),
      tagSuggestionNote({ ...TAGS, auto: false, answerer: null }),
    ],
  },
  {
    name: "unknownRepoRefusal",
    module: "core/orchestrator/unknownRepoRefusal.ts",
    receiver: "first mate",
    occasion: "The first mate started a worker with a repo_id the app does not hold.",
    step: 4,
    render: () => [unknownRepoRefusal("quizlab", REPOS), unknownRepoRefusal("nothing", REPOS)],
  },
  {
    name: "implausibleReport",
    module: "core/orchestrator/reportPlausibility.ts",
    receiver: "crewmate",
    occasion: "A crewmate's report was set aside as not reading like a report.",
    step: 4,
    render: () =>
      ["Done.", "Finished the timer <tool_call> now.", "Finished the quiz timerไทย today."].map(
        (text) => implausibleReport(text) ?? "",
      ),
  },
  {
    name: "heldMergeWords",
    module: "core/orchestrator/heldMergeWake.ts",
    receiver: "first mate",
    occasion: "A merge the app or a standing direction approved is held off the captain's stack.",
    step: 9,
    render: () => [
      heldMergeWords({ issuer: "autonomy", heldNote: "note-1", head: "abc1234", checks: "red" }),
      heldMergeWords({ issuer: "direction", heldNote: "note-1", head: "abc1234" }),
    ],
  },
  {
    name: "RESTART_REPLAY_NOTE",
    module: WAKES,
    receiver: "crewmate",
    occasion: "A quit or crash cut short the turn serving a message, and the next launch delivers it again.",
    step: 8,
    render: () => RESTART_REPLAY_NOTE,
  },
  {
    name: "PROVIDER_FAILED_RETRY_LINE",
    module: WAKES,
    receiver: "crewmate",
    occasion: "The provider failed a crewmate's turn, and the app sends its message again.",
    step: 8,
    render: () => PROVIDER_FAILED_RETRY_LINE,
  },
  {
    name: "keptReportNote",
    module: WAKES,
    receiver: "crewmate",
    occasion: "A crewmate's last turn called report, then stopped before it ended clean.",
    step: 8,
    render: () => keptReportNote("Added the quiz timer; tests pass."),
  },
  {
    name: "CAPTAIN_FILES_MISSING",
    module: WAKES,
    receiver: "crewmate",
    occasion: "Text files the captain sent with a message did not arrive on the crewmate's computer.",
    step: 8,
    render: () => CAPTAIN_FILES_MISSING,
  },
  {
    name: "FILES_LEFT_OUT",
    module: WAKES,
    receiver: "first mate",
    occasion: "A lane row that carried the captain's text files is quoted outside its lane.",
    step: 8,
    render: () => FILES_LEFT_OUT,
  },
  {
    name: "FILES_NOT_ARRIVED",
    module: WAKES,
    receiver: "first mate",
    occasion: "A lane row whose files never reached the crewmate is quoted outside its lane.",
    step: 8,
    render: () => FILES_NOT_ARRIVED,
  },
  {
    name: "GUIDANCE_MARK_WORDS",
    module: WAKES,
    receiver: "crewmate",
    occasion: "The captain's steer reaches a task whose kept merge approval stands.",
    step: 9,
    render: () => GUIDANCE_MARK_WORDS,
  },
  {
    name: "CAPTAIN_WORDS_FROM_THE_COMMAND",
    module: WAKES,
    receiver: "first mate",
    occasion: "The captain's words came from the captain's own command.",
    step: 4,
    render: () => CAPTAIN_WORDS_FROM_THE_COMMAND,
  },
  {
    name: "spokenOnACallNote",
    module: WAKES,
    receiver: "first mate",
    occasion: "The captain spoke the words on a call with the first mate.",
    step: "none",
    render: () => spokenOnACallNote(),
  },
  {
    name: "FEEDBACK_REQUEST_NOTE",
    module: WAKES,
    receiver: "first mate",
    occasion: "The captain's message starts with /feedback.",
    step: "none",
    render: () => FEEDBACK_REQUEST_NOTE,
  },
];
