import {
  type ChangePresentationDraft,
  changePresentationDraftSchema,
  type PresentationRecovery,
  presentationRecoverySchema,
  type StoryAround,
  storyAroundSchema,
} from "../../../local/shared/changePresentation.ts";
import {
  CHECK_DECLARATION_VERDICTS,
  MERGE_GUIDANCE_IMPACTS,
  MERGE_REPAIR_IMPACTS,
} from "@shared/checkRepair";
import { Type } from "../../../local/typebox.ts";
import { type AppToolWordsMode, appTool, appToolWordsMode } from "../axi/appToolWords";
import {
  stringEnum,
  zodParameter,
} from "../../../local/core/session/tools.ts";

/**
 * The crewmate's pair where the project lives (git integration PR 1.2,
 * `docs/forge.md`): `open_change` offers the task's working copy as a
 * proposed change - a pull request on GitHub, a merge request on GitLab, the
 * branch sent up on a plain Git host - and `check_change` reads its checks, which the host then
 * watches until they finish (`../orchestrator/checkWatch.ts`), waking the
 * crewmate on the first failed check and again when they finish, instead
 * of letting it re-read. Both go through the app's
 * own sign-in and the forge seam, so the crewmate needs no program of its
 * own to reach the host, and the reading lands on the task's record where
 * the fact strip and the CI round counter read it. Each is one entry of the
 * crewmate tool spec (`../session/tools.ts`), so the Claude client's tool
 * server serves the same names and descriptions; every rule a Claude
 * crewmate must see lives in the description, which stays under the
 * client's cap.
 */

export const OPEN_CHANGE_TOOL_NAME = "open_change";
export const CHECK_CHANGE_TOOL_NAME = "check_change";

export const OPEN_CHANGE_TOOL_DESCRIPTION = [
  "Offer your branch as a GitHub PR, GitLab MR, or pushed branch on a plain Git host. On GitHub or GitLab, push first; the app's sign-in answers the host.",
  "Native-media hosts upload inspected media before opening or replacing a story, unless card-only. A failed or uncertain upload opens no PR (even a draft): report the blocker, never omit evidence. Other hosts publish text; plain Git keeps the story on its card.",
  "body replaces the description and is read back. Saved-story replacement preserves surrounding text (edit with around). Held writes are read first; a closed story PR stops publication.",
].join(" ");

/** The around parameter's own words: no app tool describes a nested field, so from and to are explained here (INF-497). */
export const OPEN_CHANGE_AROUND_DESCRIPTION = [
  "Edit one passage around this task's saved story on its open PR/MR, not the story; pass the newest presentation revision.",
  "from is the exact passage, found once above or below the story; to replaces it.",
  "If changed since your read, the passage is not found: nothing is sent and the answer quotes current words. Change a person's words only when asked.",
].join(" ");

export const CHECK_CHANGE_TOOL_DESCRIPTION = [
  "Read the latest PR's checks, runs, workflows, events, mergeability and version changes. facts.main: failed check's latest default-branch run (evidence of cause, never a merge input).",
  "The merge card signals readiness; checks hold merges and the captain authorizes them separately. Declare only flake, settled or answered (with headSha and evidence); settle at repair's headSha with repairId and outcome, explaining renamed jobs. Facts list absent repair checks without guessing replacements.",
  "repair records your fix. Judge readiness, flakes, settlement and when to stop from your delivery guidance, not a host count. Raw readings never settle a repair.",
  "Empty or all-skipped hosted readings stay pending. absentChecks records positive no-CI evidence from trusted default-branch policy and local gate (with pull or on your PR; time, history or missing workflows prove nothing).",
  "The app wakes you on first failure and completion of watched checks; end your turn (no watchable checks means no wake).",
  "conflictRepair and captainGuidance grant no fresh merge consent.",
  "A merge past branch rules names its review on a card without presentation; a saved-story merge card gives presentation and omits review (pull selected it); otherwise put pull's review id in the merge effect (after closes or continues the task).",
].join(" ");

/** The rebuild parameter's own words (docs/forge.md, "A rebuild on a new branch"). */
export const REBUILD_DECLARATION_DESCRIPTION = [
  "When you rebuild this task's work on a new branch of your own, check it out and declare it here, on its own: it becomes the task's change, so readings, the merge card, the batch and reviews follow it.",
  "The old branch is kept, never deleted. evidence says why the work moved.",
].join(" ");

/**
 * The batch parameter's own words. What each answer means, and what follows
 * it, is the batch-repair skill's, which the repair task's brief names and
 * its crewmate reads before declaring (docs/forge.md, "Batches of your own").
 */
export const BATCH_DECLARATION_DESCRIPTION = [
  "From the task repairing a held batch in your project, declared as the batch-repair skill says, which you read first: fix true makes your own change its fix; sendBack names each change at fault by task key, with the reason its crewmate reads; passed, never beside sendBack, names the held version or the early run's version when a rerun passed its failed checks;",
  "evidence accounts for every failed test against every change. Give fix, sendBack, passed, or fix with one of them.",
].join(" ");

/**
 * The declaration parameter's own words: the answer to the host's own merge
 * queue a Claude crewmate must see is here.
 */
export const REMOVAL_ANSWER_DESCRIPTION = [
  "verdict answered: the host's merge queue removed headSha, your pull request's current version, without merging it, and you judged nothing is left to change there.",
  "Say in evidence what the queue said and why it is answered.",
  "Under the captain's kept merge approval the host sends that version to the queue once more; put up no merge card.",
  "A version with something left to fix gets the fix, never an answer.",
].join(" ");

/** The conflictRepair parameter's own words: the rule a Claude crewmate must see is here. */
export const CONFLICT_REPAIR_DESCRIPTION = [
  "After a refused merge click, declare the repair before another review. Kept merge approval and Careful approval history are separate; history alone lets you declare a same-change repair but never merges it.",
  "fromHead is the approved head or last accepted repair; toHead the pushed head (or committed head for local work); newBase the target branch commit (or, when built on another task's approved version, its newest approved version).",
  "none keeps approval: after checks pass the host republishes the unchanged story at the repaired version, then merges; end your turn without a card. changed-work ends approval: show a new merge card. unknown holds merge; after your turn an independent crewmate assesses the repair and its verdict decides. Do not declare it again.",
  "changedPaths lists every path differing from the approved change. Few lines or only conflicted files is not proof: compare behavior.",
].join(" ");

/** The captainGuidance parameter's own words: the rule a Claude crewmate must see is here. */
export const CAPTAIN_GUIDANCE_DESCRIPTION = [
  "New captain words while merge approval is kept hold the merge until you declare their impact.",
  "mark is the newest message number you read; unread marks stay held.",
  "none keeps the approved work and merge; changed-work ends approval: do the work and show a new merge card.",
  "evidence says why.",
].join(" ");

/** The skipRules parameter's own words: the rule a Claude crewmate must see is here (FI3-1571 piece 2). */
export const SKIP_RULES_DESCRIPTION = [
  "With pull, prepare a GitHub merge past branch rules your sign-in may skip, failed checks included: headSha is the version read; method squash.",
  "It needs your exact-version judgment; the host verifies what it would skip.",
  "The review and merge card name each rule and failed check; only the captain's click sends it, once, at that version.",
].join(" ");

/**
 * The story parameter's own words (INF-733): the relationships
 * `evidenceRelations` and `ChangePresentations.prepare` refuse are in no
 * schema, so they are said here, beside the commit-id pattern the served
 * schema also declares and the item counts it leaves to the parse
 * (`zodParameter`).
 */
/**
 * INF-2796: the steps the merge card draws and the merge files, said where
 * a crewmate writes them; the card draws them, so no prose repeats them.
 */
export const AFTER_MERGE_STORY_RULE =
  "Optional afterMerge: work started once this merges, not repeated in prose; task: an unstarted task's key; doer firstmate for a change in the app itself (Automation, settings, directions): it files a task assigned to the first mate, which may name blockedBy. When shipping a slice, holds names tasks waiting on yours (tasks key, blocked tasks) that still need the step's work: they wait for the step, not this merge. uses names what a step needs the captain's yes to use (resource, check, possible cost or change): their merge click allows it, so the step does not ask again; a merge the app makes alone allows nothing.";

/**
 * INF-3749's free-form part, as the captain amended it: "a freeform
 * expression of what changed" that replaces the structured What changed on
 * the card and "follow[s] the picture-first principle as well".
 */
export const WHAT_CHANGED_PART_RULE =
  "Optional whatChangedPart names an HTML file in your card body folder drawn under What changed on the merge card (PR keeps bullets): lead with a figure/picture per change and one sentence beside each, rest in <details>, no question or button.";

/**
 * INF-7850's merge-card-files part: the story, not the card call, names the
 * files its merge card offers, so the saved story stays the card's one source.
 */
export const STORY_FILES_RULE =
  "Optional files the merge card offers to save (never uploaded): {path} of an added/edited file, by its project path, read from head; or {path, madeFrom} of a generated file (absolute or working-copy-relative path, full commit id). Later pushed versions retake in-change files and mark made ones earlier.";

export function prepareChangeStoryDescription(mode?: AppToolWordsMode): string {
  return [
    "why one sentence; whatChanged 1-5 one-clause bullets of user gain; before and after one sentence each with measured numbers; checked 1-6 observed {check, result} facts outside recorded scenarios. With live validation, give one public validationRows [{id, scenario, evidence}] per scenario (app adds results/counts). Kept files open only on the merge card, never upload.",
    "Optional sections (up to 8): {id, data} matching a runbook schema, or {title, place why|what-changed|before-after|checked|how-it-was-checked|heading, order?, body, text} (body HTML file like whatChangedPart; text 1-20 PR lines).",
    WHAT_CHANGED_PART_RULE,
    STORY_FILES_RULE,
    `requiredActions entries follow ${appTool("emit_card", mode)}'s required_actions rules; keep crew work in afterMerge.`,
    "base, head and captureHead are full 40-char git rev-parse commit ids; later revisions keep the first base and kept Before media.",
    "Before media name base, After media head; another version needs applicability and is kept, not displayed. Kind new has no Before.",
    "layout adjacent needs 2 media per state.",
    "Every After picture or poster carries faults, your answer for its final take to what a person using the view would call wrong: [] when nothing. Faults your change caused are refused (fix, retake, re-answer); before-change/chosen faults stay on the record, never drawn.",
    "One map view may sit beside noPicture when nothing on screen changed (PR shows its After picture).",
    "squash: {subject, body} sets separate commit text, footers included; omit it to use the title and whatChanged paragraphs.",
    "Public-writing rules apply (write for a stranger); publishable true declares you read it whole once as that stranger and it holds nothing personal or local.",
    AFTER_MERGE_STORY_RULE,
  ].join(" ");
}


export const SHOW_MERGE_CARD_TOOL_NAME = "show_merge_card";

/** show_merge_card's own words (INF-3717 piece 2): every rule a Claude crewmate needs is here. */
export function showMergeCardToolDescription(mode?: AppToolWordsMode): string {
  return [
    "Show your merge card in one call after committing. Pass story for new/changed words; omit to use the newest.",
    "The app prepares, publishes and opens the PR, stopping at the first missing commit, push, review, proof, passing checks or closed waits. Accepted proof refreshes it; unchanged words add no revision.",
    "The answer names actions, missing item and owner; act or end your turn, then call again.",
    "The app builds the saved-story card and merge action (give no body, risk, required actions or actions). Reuse id to revise an open card; after the captain answers, the app uses a new id.",
    `Use ${appTool("prepare_change", mode)}, ${appTool("open_change", mode)} and ${appTool("emit_card", mode)} only for surrounding text, uncertain writes, another project, a stacked change, an upstream contribution or a fork review.`,
  ].join(" ");
}


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 172
  (mode?: AppToolWordsMode) => ({
    name: "prepare_change",
    label: "Prepare change story",
    description:
      "Prepare a two-tier story without showing a card or uploading. Commit demonstrated code first; use one title for story, PR and merge card. Aim for 150 open words on the card, 250 on the PR; fold commands, file names, counts, unfinished work and the PR's risk table, omitting empty sections and boilerplate. Never write versions, hashes or revisions in text; use base, head and captureHead. Pair ordered Before/After views under one heading; stack recordings. Inspect publishable media; drawn figures need inspected raster exports (host keeps immutable copies in the task card folder). Publish no private threads, local paths or secrets. Put public templates and issue refs in projectText. No setting change, new approval, upload fallback or evidence commit.",
    parameters: Type.Object({
      story: zodParameter<ChangePresentationDraft>(changePresentationDraftSchema, {
        dropPatterns: true,
        description: prepareChangeStoryDescription(mode),
      }),
    }),
  }),
  // upstream line 206
  (mode?: AppToolWordsMode) => ({
    name: OPEN_CHANGE_TOOL_NAME,
    label: "Open change",
    description: OPEN_CHANGE_TOOL_DESCRIPTION,
    parameters: Type.Object({
      title: Type.String({ description: "The pull request's title" }),
      repository: Type.Optional(
        Type.String({
          description: `Project by name or owner/name: your task's own, or another the app manages, from the branch you pushed there (name it with branch), with body as its description. It becomes your current change: ${appTool("check_change", mode)} and merge act there. An unmanaged project is refused.`,
        }),
      ),
      base: Type.Optional(
        Type.String({
          description:
            "The branch the change targets instead of the default one, such as a stacked change's; applies when it opens.",
        }),
      ),
      branch: Type.Optional(
        Type.String({
          description:
            "An existing pushed branch the captain asked to open the change from instead of your task's own: it opens unchanged and becomes your current change. A project that merges in batches refuses it unless base makes it a stacked change.",
        }),
      ),
      body: Type.Optional(
        Type.String({
          description:
            "The description, on a host that keeps one; on an open change it replaces the description.",
        }),
      ),
      presentation: Type.Optional(
        Type.Integer({
          minimum: 1,
          description: `The revision ${appTool("prepare_change", mode)} returned.`,
        }),
      ),
      recovery: Type.Optional(
        zodParameter<PresentationRecovery>(presentationRecoverySchema, {
          description:
            "Deliberate recovery only, never an automatic retry: retryOpening after the earlier uncertain opening was read and no open PR exists; retryUploads names the exact uncertain digests after a card disclosed possible orphan uploads and the captain chose another attempt; replaceRegion is the exact edited region shown with the saved story on a card, after the captain chose to republish. For a squash reconciliation, read the current PR and story, then pass squash: {reading, subject, body} alone with the reading named in the refusal. This changes no public text.",
        }),
      ),
      around: Type.Optional(
        zodParameter<StoryAround>(storyAroundSchema, {
          description: OPEN_CHANGE_AROUND_DESCRIPTION,
        }),
      ),
      record: Type.Optional(
        Type.Literal(true, {
          description:
            "On GitHub, add the review record to the end of the saved story when a failed check asks for it and the project's own workflow files do not name it. It is written only while a passed review and accepted live validation cover the version.",
        }),
      ),
    }),
  }),
  // upstream line 288
  (mode?: AppToolWordsMode) => ({
    name: SHOW_MERGE_CARD_TOOL_NAME,
    label: "Show merge card",
    description: showMergeCardToolDescription(mode),
    parameters: Type.Object({
      id: Type.String({
        description: "The merge card's stable kebab-case id, such as merge-footer-fix.",
      }),
      // A tool's schema is standing context, so the full shape and its rules
      // are served once, on prepare_change, and this object preserves the
      // draft whole for the same parse before staging. A command's schema is
      // only its help, read when needed, and a bare object there left the
      // shape unread, so commands carry the shape here too.
      story: Type.Optional(
        (mode ?? appToolWordsMode()) === "commands"
          ? zodParameter<ChangePresentationDraft>(changePresentationDraftSchema, {
              dropPatterns: true,
              description: `A change story in ${appTool("prepare_change", mode)}'s story shape and rules.`,
            })
          : Type.Unsafe<ChangePresentationDraft>({
              type: "object",
              description: `A change story in ${appTool("prepare_change", mode)}'s story shape and rules.`,
            }),
      ),
      reply: Type.Optional(
        Type.String({
          description: `As ${appTool("emit_card", mode)}'s reply, when the card answers the captain's words.`,
        }),
      ),
      interim: Type.Optional(
        Type.Boolean({
          description: `As ${appTool("emit_card", mode)}'s interim.`,
        }),
      ),
      answers_message: Type.Optional(
        Type.Integer({
          minimum: 1,
          description:
            "The number of the captain's message under this card that reply answers; a reply that answers it names it.",
        }),
      ),
      after: Type.Optional(
        stringEnum(["close", "continue"], {
          description: "As a merge effect's after; close is the default.",
        }),
      ),
      asks_first: Type.Optional(
        Type.String({
          description: "As a merge effect's asks_first.",
        }),
      ),
      since_seen: Type.Optional(
        Type.String({
          description: `As ${appTool("emit_card", mode)}'s since_seen.`,
        }),
      ),
    }),
  }),
  // upstream line 388
  {
  name: CHECK_CHANGE_TOOL_NAME,
  label: "Check change",
  description: CHECK_CHANGE_TOOL_DESCRIPTION,
  parameters: Type.Object({
    change: Type.Optional(
      Type.String({
        description:
          "One of your task's change ids; naming another pull request's change makes it your current change. Another task's is refused.",
      }),
    ),
    declaration: Type.Optional(
      Type.Object(
        {
          headSha: Type.String(),
          verdict: stringEnum(CHECK_DECLARATION_VERDICTS),
          evidence: Type.String(),
          check: Type.Optional(Type.String()),
          repairId: Type.Optional(Type.String()),
          outcome: Type.Optional(stringEnum(["passed", "failed", "superseded", "void"])),
        },
        { description: REMOVAL_ANSWER_DESCRIPTION },
      ),
    ),
    diagnosis: Type.Optional(
      Type.Object(
        {
          headSha: Type.String(),
          check: Type.String(),
          classification: stringEnum([
            "own-regression",
            "baseline-blocked",
            "suspected-flake",
            "unknown",
          ]),
          evidence: Type.String(),
          dependencyTask: Type.Optional(Type.String()),
          changedTest: Type.Optional(Type.Boolean()),
        },
        {
          description:
            "Read the failed step and logs. For baseline-blocked, show the same failure on untouched main and name its separate owner; for a test, show that same test failing there. A test your change adds has no baseline: own-regression. changedTest means you added or edited the failing test; suspected-flake requires false.",
        },
      ),
    ),
    repair: Type.Optional(
      Type.Object(
        {
          id: Type.String(),
          sourceHead: Type.String(),
          headSha: Type.String(),
          check: Type.String(),
          evidence: Type.String(),
        },
        {
          description:
            "Declare your repair before reading its new head; reuse the id on retries of this declaration.",
        },
      ),
    ),
    rerun: Type.Optional(
      Type.Object(
        {
          headSha: Type.String(),
          check: Type.String(),
          evidence: Type.String(),
        },
        {
          description:
            "Record the evidenced decision to rerun; the host places no rerun count limit.",
        },
      ),
    ),
    conflictRepair: Type.Optional(
      Type.Object(
        {
          fromHead: Type.String(),
          toHead: Type.String(),
          newBase: Type.String(),
          impact: stringEnum([...MERGE_REPAIR_IMPACTS]),
          changedPaths: Type.Array(Type.String()),
          evidence: Type.String({ description: "How you compared the approved behavior" }),
          validation: Type.String({ description: "The validation you ran at toHead" }),
        },
        { description: CONFLICT_REPAIR_DESCRIPTION },
      ),
    ),
    captainGuidance: Type.Optional(
      Type.Object(
        {
          mark: Type.Integer({ minimum: 1 }),
          impact: stringEnum([...MERGE_GUIDANCE_IMPACTS]),
          evidence: Type.String({
            description: "Why the captain's words do or do not change the work",
          }),
        },
        { description: CAPTAIN_GUIDANCE_DESCRIPTION },
      ),
    ),
    pull: Type.Optional(
      Type.Integer({
        minimum: 1,
        description:
          "Prepare a merge review of any open pull request in the task's project, or in the project your current change is in when it is that change: it becomes your current change. Grants no approval and merges nothing.",
      }),
    ),
    skipRules: Type.Optional(
      Type.Object(
        { headSha: Type.String(), method: stringEnum(["squash"]) },
        { description: SKIP_RULES_DESCRIPTION },
      ),
    ),
    absentChecks: Type.Optional(
      Type.Object(
        {
          headSha: Type.String(),
          evidence: Type.String(),
          localGate: Type.String(),
          project: Type.Optional(Type.Boolean()),
        },
        {
          description:
            "Head-bound declaration that this version intentionally has no checks. Does not waive a failed, pending or unreadable check. project true, for your own change only, also records that the project's pull requests run no checks, as its default branch shows: later changes and batches read no checks, unwatched, until a check runs.",
        },
      ),
    ),
    batch: Type.Optional(
      Type.Object(
        {
          fix: Type.Optional(Type.Boolean()),
          sendBack: Type.Optional(
            Type.Array(Type.Object({ task: Type.String(), reason: Type.String() })),
          ),
          passed: Type.Optional(Type.String()),
          evidence: Type.String(),
        },
        { description: BATCH_DECLARATION_DESCRIPTION },
      ),
    ),
    rebuild: Type.Optional(
      Type.Object(
        { branch: Type.String(), evidence: Type.String() },
        { description: REBUILD_DECLARATION_DESCRIPTION },
      ),
    ),
  }),
  },
];
