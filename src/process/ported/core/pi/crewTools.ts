import { DONE_WHYS } from "@shared/deliveryFacts";
import { reasoningChoiceSchema } from "@shared/modelSlots";
import { CLASSIFIABLE_KINDS } from "@shared/routingPolicy";
import { Type } from "../../../local/typebox.ts";
import { stringEnum } from "../../../local/core/session/tools.ts";

export const PLACEMENT_REQUIREMENTS_PARAM = Type.Object(
  {
    systems: Type.Optional(
      Type.Array(stringEnum(["macos", "linux"]), { minItems: 1, maxItems: 2 }),
    ),
    chips: Type.Optional(Type.Array(stringEnum(["arm64", "x64"]), { minItems: 1, maxItems: 2 })),
    tools: Type.Optional(
      Type.Array(Type.String({ pattern: "^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$" }), { maxItems: 32 }),
    ),
    profile: Type.Optional(stringEnum(["conversation", "standard", "heavy"])),
  },
  { additionalProperties: false },
);

/**
 * The version a review ask assigned, and whether its builder held edits
 * not yet committed then: true, false, or null when that could not be read.
 */
export type ReviewAssigned = { head: string; uncommitted: boolean | null };

/** What a review ask's answer says about the version it assigned (INF-3141). */
export function reviewAssignedWords(review: ReviewAssigned): string {
  const head = review.head.slice(0, 7);
  return ` The review is assigned the builder's committed version ${head}.${
    review.uncommitted === true
      ? " The builder also has edits not yet committed; the review does not see them, and once they are committed a later review turn takes the newer version."
      : review.uncommitted === null
        ? " Whether the builder has edits not yet committed could not be read."
        : ""
  }`;
}


export const CLOSING_SENTENCE_DESCRIPTION =
  "Required except done answered or carried_on, and then too when the close ends the captain's merge click on a card: one plain sentence for the captain on what became of the work and why, which the app also writes in that card's thread as your line.";

export function closingSentenceMissing(mode: string): string {
  return `Not closed: ${mode} needs closing_sentence, one plain sentence for the captain on what became of this task's work and why. Call it again with one.`;
}

/** What `internal_step` means, shared by spawn_crewmate and create_task. */
export const INTERNAL_STEP_DESCRIPTION =
  "True when the captain did not ask for this work: a sequence step, a helper another task needs, a crewmate's request, or work you start unasked. Its drop or finish puts no note up; a merge or release still does. A step's answer goes to the next step, and once that step has started you close it with settle_task done, why answered. Omit it when the captain asked for this result - by message or card choice: that stays theirs to close. Work you file answering an automation, or a report or notice of work one led to, with no words of theirs, is marked for you; pass false only for a run's one answer to them, such as a briefing.";

/**
 * What `basis` means, shared by spawn_crewmate and create_task: a planned
 * step names its basis the same way a spawn does, and the host verifies it
 * when the step dispatches.
 */
export const BASIS_DESCRIPTION =
  "The task (id or key) whose report specifies this work, or whose reproduction it fixes. Name it only when that task carries it; the host ignores an unverified basis.";

function groupDescription(lead: string, rules: Record<string, string>): string {
  return [lead, ...Object.entries(rules).map(([name, rule]) => `${name}: ${rule}`)].join("\n");
}

/**
 * The intent's typed constraints and delivery note, shared by spawn_crewmate
 * and create_task: a planned step carries the same intent a spawn does, and
 * its brief prints a free constraint verbatim under the user's words. What
 * each field means rides the array's own description (contract v4.13): a
 * Claude seat's client drops every description below a top-level parameter.
 */
// INF-9858: the first mate kept the goal clean but wrote the consent ask into the operation
// constraint, which the brief prints beside the goal.
export const CONSTRAINTS_DESCRIPTION = groupDescription(
  "Constraints. Add no ask, here or in the goal, for a confirmation the captain's words already gave.",
  {
    kind: "read-only: answer; operation: named effect; never code, merge or prepare a merge card. Steer the pull request's owning crewmate to its merge card (past branch rules, check_change skipRules), or start one without this kind; otherwise change; free: relayed verbatim",
    text: "Required when kind is free; optional qualifier otherwise",
  },
);

export const CONSTRAINTS_PARAM = Type.Optional(
  Type.Array(
    Type.Object({
      kind: stringEnum([
        "read-only",
        "operation",
        "tests-required",
        "no-new-deps",
        "minimal-diff",
        "free",
      ]),
      text: Type.Optional(Type.String()),
    }),
    { description: CONSTRAINTS_DESCRIPTION },
  ),
);

export const DELIVERY_NOTE_PARAM = Type.Optional(
  Type.String({
    description:
      'Delivery expectation refining the repository posture, e.g. "stack on top of PR 41". A posture override is delivery_ask, not this.',
  }),
);

/**
 * What each work-shape fact in spawn_crewmate's `shape` group means. The
 * rules ride the group's own description, never the fields' (contract
 * v4.13): a Claude seat's client drops every description below a top-level
 * parameter, and a Pi seat reads the same words in the same place.
 */
const SHAPE_FIELD_RULES = {
  ongoing:
    "True for work continuing across turns until explicitly finished; routine personal-workspace turns commit without waking the first mate.",
  intelligence:
    "Low, medium or high; premium needs the captain's premium ask. To the captain a level is its difficulty: high Hard, medium Normal, low Simple, premium On demand.",
  kind: "Declare kind: read-only answers use plan/retrieval/research/reproduce; changes use implement/fix/chore. The classifier sorts what you omit; review is host-owned.",
  delivery_ask:
    "Only when the user asked in words for this task to ship as a pull request or stay local. The repository default is unchanged.",
  basis: BASIS_DESCRIPTION,
  premium_ask:
    'True only when the user asked for an on demand (premium) model or the best model in words, or clicked your "Try an on demand model" action. Never your own judgment.',
  override_speed: "As update_task.crew_speed.",
  override_reasoning: "As update_task.reasoning.",
  override_model_id:
    "The user-named model, as the task-settings guide says. Only when named by the user; it wins when available; otherwise the task waits for a computer serving it. Omit for normal routing.",
  escalate_from:
    "Task (id or key) whose result the user rejected, only under the escalation rule. The host stops that attempt, keeps its branch and report, and runs this one a tier up.",
  rigor_ask: "Only when the user said in words how careful to be.",
  autonomy_ask:
    "Only when the user said in words whether this task merges its green work itself (true) or asks first (false). The repository default is unchanged.",
  runs_on_ask: "As update_task's runs_on.",
  internal_step: INTERNAL_STEP_DESCRIPTION,
  unsafe_data_reader:
    "True only on a read-only task, given the read-only constraint, whose brief reads words strangers can write, such as its project's issues and pull requests. Its crewmate gets no shell or browser and reads only its own project (or with no repo_id an empty folder of its own), the integrations' reads the captain set to Always allow, and public web pages, each new address waiting for the captain's click once it holds something of theirs; every other call it makes waits for the captain's click. It has no folder for files, so it can never open an email's attachment or any other file an integration saves: a brief that needs one is not a reader's.",
  in_folder: "Operate in the project's folder; ships nothing.",
  skipped_plan_because:
    "For a direct build without a chosen basis, which sequences test parts passed. The host shows it unjudged.",
  review_of:
    "Task whose committed work an independent reviewer checks read-only; its fields: the delivery guide. On a planning task it critiques the ready plan card instead.",
  repairs_batch:
    "True only on the one task you start to repair a project's held batch, as its wake says.",
} as const satisfies Record<keyof typeof SHAPE_FIELDS, string>;

/** What each wait in spawn_crewmate's `start_after` group means, on the group (v4.13). */
const START_AFTER_FIELD_RULES = {
  after_task: "the named task finishes; the same as one blocked_by entry",
  when_quota_resets:
    "quota returns for a scope: a provider name from the quota line, or bucket:premium / bucket:high / bucket:medium / bucket:low",
  at_time: "an ISO 8601 date-time",
  reason: "with at_time only: one line of what it waits for",
} as const satisfies Record<keyof typeof START_AFTER_FIELDS | "reason", string>;

/** What spawn_crewmate's `shape` group holds (contract v4.12, primitives P7; its fields' rules since v4.13). */
export const SHAPE_GROUP_DESCRIPTION = groupDescription(
  "Facts the host routes and ships work by. Set each only as its rule says and omit the rest.",
  SHAPE_FIELD_RULES,
);

/** What spawn_crewmate's `start_after` group holds (contract v4.12, primitives P7; its fields' rules since v4.13). */
export const START_AFTER_GROUP_DESCRIPTION = groupDescription(
  "Queue this work instead of starting it now, until one of these; omit the group to start now.",
  START_AFTER_FIELD_RULES,
);

const SHAPE_FIELDS = {
  ongoing: "boolean",
  intelligence: "string",
  kind: "string",
  delivery_ask: "string",
  basis: "string",
  premium_ask: "boolean",
  override_model_id: "string",
  override_speed: "string",
  override_reasoning: "string",
  escalate_from: "string",
  rigor_ask: "string",
  autonomy_ask: "boolean",
  runs_on_ask: "string",
  internal_step: "boolean",
  unsafe_data_reader: "boolean",
  in_folder: "boolean",
  skipped_plan_because: "string",
  review_of: "string",
  repairs_batch: "boolean",
} as const;

const START_AFTER_FIELDS = {
  after_task: "string",
  when_quota_resets: "string",
  at_time: "string",
} as const;


/**
 * A task's result shape (INF-799): any JSON object, checked by the host when
 * it is named, written as the bare keyword so every seat reads a few
 * characters of it on every request (the fixed-context budget).
 */
export const RESULT_SCHEMA_PARAM = Type.Unsafe<Record<string, unknown>>({ type: "object" });

/**
 * A branch is chosen before the builder has a working copy in which to read project instructions.
 */
export const BRANCH_PARAM = Type.String({
  description:
    "The final branch name. Use the destination base's naming instructions and applicable standing directions; runbook words fill gaps. Omit for a title slug and task code.",
});

/**
 * A task's own branch (docs/forge.md, "A task's own branch"): this
 * description, which create_task and update_task point to, says what it is
 * and when; its rules are the delivery guide's (`DELIVERY_GUIDE`).
 */
export const INTO_PARAM = Type.String({
  description:
    "The branch this task starts from and its change goes into, when the captain names a branch for this one piece of work; it wins over the project's working branch. Its rules: the delivery guide.",
});

export const NOTHING_SPAWNED = "Nothing was spawned.";
/**
 * spawn_crewmate's `from_card` (INF-3071's plan, its second change): the
 * card whose thread holds the captain's reply this work answers, so the app
 * writes a line there naming the task, ended cards included.
 */
export const FROM_CARD_DESCRIPTION =
  "Card id whose captain reply this work answers, yours or one a crewmate's report names; the app writes a line there naming the task.";


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 674
  {
    name: "spawn_crewmate",
    label: "Spawn crewmate",
    description: [
      "Commission a crewmate for project work or evidence-gathering investigation.",
      "Pass a goal, the user's verbatim words, typed constraints and an optional delivery note;",
      "the crewmate briefs itself; do not author a brief.",
      "Pass repo_id to bind a project, or omit it for the default workspace.",
      "Lessons and the user's own panels on the rails use personal_ui true: the",
      "host binds the personal workspace itself (no repo_id) and the crewmate builds in place,",
      "so name an existing surface's id in the goal for a change.",
      "Before security, codesign or any Keychain command against real keychains or a project's own signing material, ask for consent on a card; never put a secret in a command line; prefer stand-ins under a scratch HOME.",
      "Returns the task id immediately;",
      "the crewmate's results arrive later as [fm-op] messages, so end your turn.",
    ].join(" "),
    parameters: Type.Object({
      title: Type.String({ description: "As create_task's title." }),
      short_title: Type.Optional(Type.String({ description: "As create_task's short_title." })),
      direction: Type.Optional(
        Type.String({
          description:
            "The standing direction behind autonomy_ask, if any. While the merge decision use is on, autonomy_ask true takes one only as update_task's direction says, with direction_item; else autonomy_ask is only for the captain's own words for this task.",
        }),
      ),
      direction_item: Type.Optional(
        Type.String({ maxLength: 20, description: "As update_task's direction_item." }),
      ),
      goal: Type.String({
        description:
          "One plain sentence: only the asked-for change. Preserve via constraints: “leave ... as it is”, not how it works now.",
      }),
      user_words: Type.Optional(
        Type.String({
          description:
            "The captain's verbatim words for this task or the ask it is a step of; outrank every elaboration downstream; else omit",
        }),
      ),
      repo_id: Type.Optional(
        Type.String({ description: "A registered repo id from the context block" }),
      ),
      personal_ui: Type.Optional(
        Type.Boolean({ description: "As above; never for a new game or app" }),
      ),
      constraints: CONSTRAINTS_PARAM,
      delivery_note: DELIVERY_NOTE_PARAM,
      parent: Type.Optional(
        Type.String({
          description: "Parent task id or key; this work inherits its project",
        }),
      ),
      blocked_by: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "Task ids or keys that must close before this work starts; queues it instead of starting now",
        }),
      ),
      priority: Type.Optional(
        Type.Integer({ minimum: 0, maximum: 3, description: "As create_task's priority." }),
      ),
      shape: Type.Optional(
        Type.Object(
          {
            ongoing: Type.Optional(Type.Boolean()),
            intelligence: Type.Optional(stringEnum(["low", "medium", "high", "premium"])),
            kind: Type.Optional(stringEnum([...CLASSIFIABLE_KINDS, "unclear"])),
            delivery_ask: Type.Optional(stringEnum(["direct-pr", "local-only"])),
            basis: Type.Optional(Type.String()),
            premium_ask: Type.Optional(Type.Boolean()),
            override_model_id: Type.Optional(Type.String()),
            override_speed: Type.Optional(stringEnum(["standard", "fast", "ultrafast"])),
            override_reasoning: Type.Optional(stringEnum(reasoningChoiceSchema.options)),
            escalate_from: Type.Optional(Type.String()),
            rigor_ask: Type.Optional(stringEnum(["quick", "standard", "reviewed"])),
            autonomy_ask: Type.Optional(Type.Boolean()),
            runs_on_ask: Type.Optional(Type.String()),
            internal_step: Type.Optional(Type.Boolean()),
            unsafe_data_reader: Type.Optional(Type.Boolean()),
            in_folder: Type.Optional(Type.Boolean()),
            skipped_plan_because: Type.Optional(Type.String()),
            review_of: Type.Optional(Type.String()),
            repairs_batch: Type.Optional(Type.Boolean()),
          },
          { description: SHAPE_GROUP_DESCRIPTION },
        ),
      ),
      placement_requirements: Type.Optional(
        Type.Object(
          {},
          {
            additionalProperties: true,
            description: "As create_task's placement_requirements.",
          },
        ),
      ),
      result_schema: Type.Optional(RESULT_SCHEMA_PARAM),
      branch_from: Type.Optional(
        Type.String({
          description:
            "Start from this task’s last commit, held here; for work on another computer, name its pushed version in the brief.",
        }),
      ),
      // Its rule is said once, in the served sequences guide, as branch_from's (INF-799).
      merge_from: Type.Optional(Type.Array(Type.String())),
      branch: Type.Optional(BRANCH_PARAM),
      into: Type.Optional(INTO_PARAM),
      start_after: Type.Optional(
        Type.Object(
          {
            after_task: Type.Optional(Type.String()),
            when_quota_resets: Type.Optional(Type.String()),
            at_time: Type.Optional(Type.String()),
            reason: Type.Optional(Type.String()),
          },
          { description: START_AFTER_GROUP_DESCRIPTION },
        ),
      ),
      from_card: Type.Optional(Type.String({ description: FROM_CARD_DESCRIPTION })),
    }),
  },
  // upstream line 898
  {
    name: "steer_crewmate",
    label: "Steer crewmate",
    description:
      "Send guidance, feedback or a follow-up to a crewmate's running or idle task. " +
      "The result says when it queued for the next turn. " +
      "Messages expect a correlated response by default; guidance-only response_mode needs none. Responses wake you at once.",
    parameters: Type.Object({
      task_id: Type.String({ description: "Task id or key from context or spawn" }),
      message: Type.String({ description: "What the crewmate should know or do next" }),
      // Its default and guidance-only behavior are in the tool description.
      response_mode: Type.Optional(stringEnum(["expected", "guidance-only"])),
      response_context: Type.Optional(
        Type.Object(
          {
            card_id: Type.String(),
            captain_message_id: Type.Integer(),
          },
          {
            description:
              "Card and captain message this request concerns; omit otherwise. Routing context, never edit permission.",
          },
        ),
      ),
      cancel_response_requests: Type.Optional(
        Type.Array(Type.String(), {
          description: "Cancel these pending response requests; closing work does not cancel them.",
        }),
      ),
      // Its meaning rides the context block's computers rule (INF-992).
      files_from: Type.Optional(Type.String()),
    }),
  },
  // upstream line 981
  {
    name: "interrupt_crewmate",
    label: "Interrupt crewmate",
    description:
      "Task lifecycle: 'interrupt' stops the current turn and ends kept merge approval; " +
      "the crewmate waits until steered. 'cancel' ends the task. " +
      "Never send lifecycle instructions as steer text.",
    parameters: Type.Object({
      task_id: Type.String({ description: "Task id or key" }),
      mode: stringEnum(["interrupt", "cancel"]),
      closing_sentence: Type.Optional(
        Type.String({
          description:
            "Required with cancel, as settle_task's. With interrupt, required when it ends the captain's merge click on a card: why, written in that card's thread as your line.",
        }),
      ),
    }),
  },
  // upstream line 1019
  {
    name: "settle_task",
    label: "Settle task",
    description:
      "merge-pr rechecks and merges the task's current pull request, or closes it as merged " +
      "if already merged and no question or other pull request is open; on Bitbucket it only closes an already-merged one, and a new merge needs the merge card's approval, even with autonomy on. land merges locally, never for direct-PR. " +
      "discard removes unwanted work unmerged; never discard results. done closes it and names why: answered " +
      "(an answer reported or handed on), finished (verified work with nothing to merge), released (you independently " +
      "verified its delivery through an external release; evidence names it), carried_on (carried_by) or merged (delivered_in: any pull request in its project, or a commit on main). " +
      "Every close stops its crewmate and keeps its work. done leaves its pull request open and records it; " +
      "carried_on closes it. Closing on your own, done holds for open decisions, parts, waits and delivery proof: " +
      "a report, its pull request closed or merged, and its work merged or named elsewhere. " +
      "captain_words passes them all. Use crew_status to pick the task id; never guess among several matches.",
    parameters: Type.Object({
      task_id: Type.String({ description: "Task id" }),
      mode: stringEnum(["merge-pr", "land", "discard", "done"]),
      why: Type.Optional(stringEnum([...DONE_WHYS])),
      carried_by: Type.Optional(
        Type.String({ description: "For carried_on: task (key or id) carrying its work" }),
      ),
      delivered_in: Type.Optional(
        Type.String({ description: "For merged: pull request number or commit id" }),
      ),
      evidence: Type.Optional(
        Type.String({ description: "For done: release or result; required for released" }),
      ),
      captain_words: Type.Optional(
        Type.String({
          description:
            "For done on the captain's own words asking the close or saying the work is over, never thanks or an acknowledgement alone: turn, or the card id or crewmate-tab they came in",
        }),
      ),
      drop_waiting: Type.Optional(
        Type.Array(Type.Integer(), {
          description:
            "For done: refusal-named ids of messages the idle crewmate no longer needs; dropped once the close goes through",
        }),
      ),
      confirm: Type.Optional(
        Type.Boolean({
          description: "Discard unmerged or uncommitted work, after the captain chose",
        }),
      ),
      proceed_with_open: Type.Optional(
        Type.Boolean({
          description: "Settle and keep open children planned, after the captain chose",
        }),
      ),
      closing_sentence: Type.Optional(Type.String({ description: CLOSING_SENTENCE_DESCRIPTION })),
    }),
  },
  // upstream line 1097
  {
    name: "move_task",
    label: "Move task",
    description:
      "Moves started work to another work computer or this computer at a safe pause; what it waits for and keeps: the task-settings guide. " +
      "Only on the captain's ask, never to balance load. " +
      "Off a computer out of reach it refuses, saying what stays behind; leave_behind, only once " +
      "the captain heard that and said yes, continues from the commit this computer holds.",
    parameters: Type.Object({
      task_id: Type.String(),
      computer: Type.Optional(
        Type.String({ description: "The computer's name or deviceId from app_state, or this-mac" }),
      ),
      cancel: Type.Optional(Type.Boolean()),
      from_card: Type.Optional(
        Type.String({
          description: "Card id whose captain choice asked this move; cancelling it then needs why",
        }),
      ),
      why: Type.Optional(
        Type.String({
          description:
            "With cancel of a move asked on a card: to the captain, what you cancel and why; the app writes it in that card's thread as your line",
        }),
      ),
      keep: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "Ignored files or folders to move too, by working-copy path, as the captain or its crewmate named them",
        }),
      ),
      // The description above is the one home of its rule.
      leave_behind: Type.Optional(Type.Boolean()),
      stay_from: Type.Optional(
        Type.String({
          description:
            "Instead of a move, alone: the captain keeps this task where its run waits, by the card or d: id its wake names. The app records it in the feed, and later line waits leave the task off the move card until it closes; a move the captain asks for still goes.",
        }),
      ),
    }),
  },
  // upstream line 1174
  {
    name: "crew_status",
    label: "Crew status",
    description:
      "Fresh structured state of the crew - one task or all. Check here before steering " +
      "or re-escalating.",
    parameters: Type.Object({
      task_id: Type.Optional(Type.String({ description: "One task id; omit for the whole crew" })),
    }),
  },
];

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 872
  namedTask: ({ key, title }: { key: string | undefined; title: string | undefined }) =>
      `${key ? `, key ${key}` : ""}${title ? `, titled "${title}"` : ""}`,
  // upstream line 893
  recordedTask: ({ taskId, named, shape, review, line }: { taskId: string; named: string; shape: { override_model_id?: string } | undefined; review: ReviewAssigned | undefined; line: string }) =>
        `Recorded task ${taskId}${named}; it is starting now, in a background tab of Pomade${shape?.override_model_id ? ", and which model took it once it runs" : ""}.${review ? reviewAssignedWords(review) : ""}${line}`,
  // upstream line 973
  steerSending: ({ params }: { params: { task_id: string } }) =>
                    `Task ${params.task_id} has your message, recorded; it is being delivered now and is retried automatically if delivery fails. Do not resend.`,
  // upstream line 976
  steered: ({ params }: { params: { task_id: string } }) =>
                      `Steered task ${params.task_id}.`,
};
