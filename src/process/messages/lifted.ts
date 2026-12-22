// The index entries of the lifted words: texts upstream writes inline in its mechanism, each a
// function of what it reads (docs/ARCHITECTURE.md, "Lifted words"), rendered with made-up inputs.

import { PORTED_WORDS as CARD_CHANNEL } from "../ported/core/axi/crewCommandTool.ts";
import { PORTED_WORDS as IDLE_LADDER } from "../ported/core/orchestrator/idleLadder.ts";
import { PORTED_WORDS as MAIN_CHECK } from "../ported/core/orchestrator/mainCheckWake.ts";
import { PORTED_WORDS as RULE_NOTES } from "../ported/core/orchestrator/ruleNotes.ts";
import { PORTED_WORDS as SETTLE_REFUSALS } from "../ported/core/orchestrator/settleRefusals.ts";
import { PORTED_WORDS as OVERFLOW } from "../ported/core/overflow.ts";
import { PORTED_WORDS as CREW_TOOLS } from "../ported/core/pi/crewTools.ts";
import { PORTED_WORDS as HOURS_END } from "../ported/core/placed/hoursEnd.ts";
import type { WordEntry } from "./types.ts";

const LADDER = "core/orchestrator/idleLadder.ts";
const SETTLE = "core/orchestrator/settleRefusals.ts";
const NOTES = "core/orchestrator/ruleNotes.ts";
const TOOLS = "core/pi/crewTools.ts";

const RULE = { id: "rule-1", prompt: "Check the QuizLab nightly build", name: "Nightly build", revision: 3 };
const TASK = { key: "QL-12" };
const RECORD = { title: "Add a quiz timer" };
const APPROVAL = { issuer: "captain", approvedHead: "abc1234" } as const;
const how = (where: string): string => RULE_NOTES.howToKeepNotes({ where, limit: "4,000" });

export const LIFTED_ENTRIES: readonly WordEntry[] = [
  {
    name: "PORTED_WORDS.noChannel",
    module: "core/axi/crewCommandTool.ts",
    receiver: "crewmate",
    occasion: "An agent runs the card command in a shell that is not a terminal of Pomade.",
    step: 2,
    render: () => CARD_CHANNEL.noChannel({ tool: "pomade-crew-card" }),
  },
  {
    name: "PORTED_WORDS.unreachable",
    module: "core/axi/crewCommandTool.ts",
    receiver: "crewmate",
    occasion: "An agent runs the card command while Pomade is closed or Crew's backend does not answer.",
    step: 2,
    render: () => CARD_CHANNEL.unreachable({ tool: "pomade-crew-card", reason: "Pomade is not open" }),
  },
  {
    name: "PORTED_WORDS.namedTask",
    module: TOOLS,
    receiver: "first mate",
    occasion: "The answer to a start names the task by its key and title.",
    step: 4,
    render: () => CREW_TOOLS.namedTask({ key: TASK.key, title: RECORD.title }),
  },
  {
    name: "PORTED_WORDS.recordedTask",
    module: TOOLS,
    receiver: "first mate",
    occasion: "A crewmate was started: the answer to `pomade-crew start`.",
    step: 4,
    render: () =>
      CREW_TOOLS.recordedTask({ taskId: "3f2a9c1e", named: `, key ${TASK.key}, titled "${RECORD.title}"`, shape: undefined, review: undefined, line: "" }),
  },
  {
    name: "PORTED_WORDS.steerSending",
    module: TOOLS,
    receiver: "first mate",
    occasion: "A message for a crewmate is kept and has not reached it yet: the answer to `pomade-crew send`.",
    step: 4,
    render: () => CREW_TOOLS.steerSending({ params: { task_id: TASK.key } }),
  },
  {
    name: "PORTED_WORDS.steered",
    module: TOOLS,
    receiver: "first mate",
    occasion: "A message reached a crewmate: the answer to `pomade-crew send`.",
    step: 4,
    render: () => CREW_TOOLS.steered({ params: { task_id: TASK.key } }),
  },
  {
    name: "PORTED_WORDS.checksUnreadableNote",
    module: "core/orchestrator/mainCheckWake.ts",
    receiver: "crewmate",
    occasion: "The checks of the branch a task's work goes into cannot be read.",
    step: 9,
    render: () => MAIN_CHECK.checksUnreadableNote({ read: { problem: "the host answered 502" } }),
  },
  {
    name: "PORTED_WORDS.truncatedText",
    module: "core/overflow.ts",
    receiver: "first mate or crewmate",
    occasion: "A text too long for its message is cut, with the rest spilled to a file.",
    step: 8,
    render: () =>
      ["head", "tail"].map((keep) =>
        OVERFLOW.truncatedText({
          keep,
          omitted: 1200,
          file: "/Users/me/.crew/overflow/report-1a2b3c4d.txt",
          text: "Ran the quiz suite: 42 tests passed and one was skipped.",
          limit: 20,
        }),
      ),
  },
  {
    name: "PORTED_WORDS.stallFact",
    module: LADDER,
    receiver: "first mate",
    occasion: "The first mate reads the crew's facts while a task has stalled.",
    step: 9,
    render: () => [
      IDLE_LADDER.stallFact({ now: 3_600_000, stalled: { since: 600_000, wakes: 1 } }),
      IDLE_LADDER.stallFact({ now: 3_600_000, stalled: { since: 0, wakes: 3 } }),
    ],
  },
  {
    name: "PORTED_WORDS.jobBoundReason",
    module: LADDER,
    receiver: "first mate",
    occasion: "A background job ran past its bound and the ladder woke the first mate.",
    step: 9,
    render: () => IDLE_LADDER.jobBoundReason(),
  },
  {
    name: "PORTED_WORDS.nudgeReason",
    module: LADDER,
    receiver: "first mate",
    occasion: "The idle ladder nudged a quiet crewmate.",
    step: 9,
    render: () => [
      IDLE_LADDER.nudgeReason({ threadUnanswered: true, note: undefined }),
      IDLE_LADDER.nudgeReason({ threadUnanswered: false, note: {} }),
      IDLE_LADDER.nudgeReason({ threadUnanswered: false, note: undefined }),
    ],
  },
  {
    name: "PORTED_WORDS.wakeReason",
    module: LADDER,
    receiver: "first mate",
    occasion: "The idle ladder woke the first mate about a quiet task.",
    step: 9,
    render: () =>
      [
        { turn: "asked", count: 3 },
        { turn: "asked", count: 1 },
        { turn: "asked", count: 2 },
        { turn: "owed", count: 2 },
        { turn: "owed", count: 1 },
        { turn: "nobody", count: 2 },
        { turn: "nobody", count: 1 },
      ].map(({ turn, count }) => IDLE_LADDER.wakeReason({ turn, count, note: undefined, wait: {} })),
  },
  {
    name: "PORTED_WORDS.answerGateReason",
    module: LADDER,
    receiver: "first mate",
    occasion: "A task waits on the captain to read its saved answer.",
    step: 9,
    render: () => IDLE_LADDER.answerGateReason(),
  },
  {
    name: "PORTED_WORDS.cardGoneText",
    module: LADDER,
    receiver: "first mate",
    occasion: "A task held for the captain closed because its card is gone.",
    step: 9,
    render: () => IDLE_LADDER.cardGoneText(),
  },
  {
    name: "PORTED_WORDS.proceedWayLabel",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A settle refused over open child tasks offers to go ahead and keep them planned.",
    step: 4,
    render: () => SETTLE_REFUSALS.proceedWayLabel({ verb: "Discard", them: "them" }),
  },
  {
    name: "PORTED_WORDS.unreadableWorkText",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A discard was refused because the task's working copy is on a computer out of reach.",
    step: 4,
    render: () => SETTLE_REFUSALS.unreadableWorkText({ task: TASK, record: RECORD }),
  },
  {
    name: "PORTED_WORDS.signInContext",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge was refused because it needs the captain's sign-in to the project's host.",
    step: 9,
    render: () => SETTLE_REFUSALS.signInContext({ record: RECORD, fact: { name: "GitHub" } }),
  },
  {
    name: "PORTED_WORDS.mergeOfferChecking",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge was refused while its merge offer is still being checked.",
    step: 9,
    render: () => SETTLE_REFUSALS.mergeOfferChecking(),
  },
  {
    name: "PORTED_WORDS.mergeVerb",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge gate's refusal names what was asked.",
    step: 9,
    render: () => ["merge-pr", "land"].map((mode) => SETTLE_REFUSALS.mergeVerb({ mode })),
  },
  {
    name: "PORTED_WORDS.mergeStanding",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge gate's refusal names the project's standing on merges.",
    step: 9,
    render: () => [
      SETTLE_REFUSALS.mergeStanding({ repo: { name: "quizlab" } }),
      SETTLE_REFUSALS.mergeStanding({ repo: undefined }),
    ],
  },
  {
    name: "PORTED_WORDS.mergeWhy",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge gate's refusal says why the merge is the captain's to decide.",
    step: 9,
    render: () => [
      SETTLE_REFUSALS.mergeWhy({
        hold: "a new commit came in",
        record: { delivery: { mergeAuthorization: APPROVAL } },
        asks: undefined,
        standing: "quizlab asks before merging",
      }),
      SETTLE_REFUSALS.mergeWhy({ hold: undefined, record: {}, asks: "d:12", standing: "quizlab asks before merging" }),
      SETTLE_REFUSALS.mergeWhy({ hold: undefined, record: {}, asks: undefined, standing: "quizlab asks before merging" }),
    ],
  },
  {
    name: "PORTED_WORDS.keptMergeWaits",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge the captain's kept approval covers waits on something before the host runs it.",
    step: 9,
    render: () => SETTLE_REFUSALS.keptMergeWaits({ kept: { ...APPROVAL, waiting: { on: "its checks" } } }),
  },
  {
    name: "PORTED_WORDS.keptMergeRefusal",
    module: SETTLE,
    receiver: "first mate",
    occasion: "The first mate asked to merge work the captain's kept approval already covers.",
    step: 9,
    render: () =>
      SETTLE_REFUSALS.keptMergeRefusal({
        verb: "Merging the pull request for",
        task: TASK,
        record: RECORD,
        why: "autonomy is off for this task (quizlab asks before merging)",
        kept: APPROVAL,
        waits: "",
      }),
  },
  {
    name: "PORTED_WORDS.mergePointer",
    module: SETTLE,
    receiver: "first mate",
    occasion: "A merge gate's refusal points at the merge card the captain clicks.",
    step: 9,
    render: () => [
      SETTLE_REFUSALS.mergePointer({ open: { held: true, cardTitle: "Merge the quiz timer", label: "Merge" } }),
      SETTLE_REFUSALS.mergePointer({ open: { cardTitle: "Merge the quiz timer", label: "Merge" } }),
      SETTLE_REFUSALS.mergePointer({ open: undefined }),
    ],
  },
  {
    name: "PORTED_WORDS.mergeRefusal",
    module: SETTLE,
    receiver: "first mate",
    occasion: "The first mate asked to merge work whose merge is the captain's to decide.",
    step: 9,
    render: () =>
      SETTLE_REFUSALS.mergeRefusal({
        verb: "Merging",
        task: TASK,
        record: RECORD,
        why: "autonomy is off for this task (quizlab asks before merging)",
        pointer: "The captain merges it from the crewmate's merge card; steer the crewmate to emit one if it has not.",
      }),
  },
  {
    name: "PORTED_WORDS.automationName",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation's task brief names the automation it serves.",
    step: "none",
    render: () => RULE_NOTES.automationName({ rule: RULE }),
  },
  {
    name: "PORTED_WORDS.notesOlder",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation's notes were written before the captain last changed it.",
    step: "none",
    render: () => RULE_NOTES.notesOlder({ notes: { revision: 2 }, rule: RULE }),
  },
  {
    name: "PORTED_WORDS.unsafeReaderSection",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An unsafe data reader an automation started gets its notes in the brief, fenced as data.",
    step: "none",
    render: () =>
      RULE_NOTES.unsafeReaderSection({
        name: 'the automation "Nightly build"',
        older: "",
        notes: { text: "Run the slow suite last." },
        fence: { label: "automation notes", value: "0a1b2c3d4e5f6a7b", at: 0 },
      }),
  },
  {
    name: "PORTED_WORDS.howToKeepNotes",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation's task brief says how to keep the automation's notes.",
    step: "none",
    render: () => how("rewrite that file in place"),
  },
  {
    name: "PORTED_WORDS.noNotesSection",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation that keeps notes has none yet when its task starts.",
    step: "none",
    render: () => RULE_NOTES.noNotesSection({ name: 'the automation "Nightly build"', how }),
  },
  {
    name: "PORTED_WORDS.notesSection",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation's task starts with the notes its earlier runs wrote.",
    step: "none",
    render: () =>
      RULE_NOTES.notesSection({
        name: 'the automation "Nightly build"',
        delivered: "/Users/me/handover/automation-notes.md",
        notes: { text: "Run the slow suite last." },
        older: "",
        how,
      }),
  },
  {
    name: "PORTED_WORDS.withCarried",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation's notes section carries lines other tasks added.",
    step: "none",
    render: () => [
      RULE_NOTES.withCarried({ carried: { words: " Other lines." }, section: "Notes section." }),
      RULE_NOTES.withCarried({ carried: undefined, section: "Notes section." }),
    ],
  },
  {
    name: "PORTED_WORDS.carriedWords",
    module: NOTES,
    receiver: "crewmate",
    occasion: "Other tasks of an automation added lines that a newer notes page left out.",
    step: "none",
    render: () => RULE_NOTES.carriedWords({ delivered: "/Users/me/handover/automation-notes-carried.md" }),
  },
  {
    name: "PORTED_WORDS.ruleGoneNote",
    module: NOTES,
    receiver: "crewmate",
    occasion: "The automation a task served was deleted before its notes came back.",
    step: "none",
    render: () => RULE_NOTES.ruleGoneNote(),
  },
  {
    name: "PORTED_WORDS.notAutomationRefusal",
    module: NOTES,
    receiver: "crewmate",
    occasion: "A report named a notes file for a task no automation started.",
    step: "none",
    render: () => RULE_NOTES.notAutomationRefusal(),
  },
  {
    name: "PORTED_WORDS.tooLongRefusal",
    module: NOTES,
    receiver: "crewmate",
    occasion: "A report's notes file is past the notes' limit.",
    step: "none",
    render: () => RULE_NOTES.tooLongRefusal({ size: 9000 }),
  },
  {
    name: "PORTED_WORDS.notTextRefusal",
    module: NOTES,
    receiver: "crewmate",
    occasion: "A report's notes file is not plain text.",
    step: "none",
    render: () => RULE_NOTES.notTextRefusal(),
  },
  {
    name: "PORTED_WORDS.changedRefusal",
    module: NOTES,
    receiver: "crewmate",
    occasion: "An automation's notes changed while the task's were being saved.",
    step: "none",
    render: () => RULE_NOTES.changedRefusal({ rule: RULE }),
  },
  {
    name: "PORTED_WORDS.savedNote",
    module: NOTES,
    receiver: "crewmate",
    occasion: "A report's notes file replaced its automation's notes.",
    step: "none",
    render: () => RULE_NOTES.savedNote({ rule: RULE, saved: { version: 4 } }),
  },
  {
    name: "PORTED_WORDS.hoursEndWorking",
    module: "core/placed/hoursEnd.ts",
    receiver: "decision model",
    occasion: "The hours a direction gives end on a computer running Automatic work: what the model works out before it answers.",
    step: "none",
    render: () => HOURS_END.hoursEndWorking(),
  },
];
