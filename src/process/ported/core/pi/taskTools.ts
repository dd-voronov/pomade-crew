import { HOLD_KINDS } from "@shared/holds";
import { reasoningChoiceSchema } from "@shared/modelSlots";
import type { PlanChange } from "../../../local/shared/planParts.ts";
import { CLASSIFIABLE_KINDS } from "@shared/routingPolicy";
import { SHORT_TITLE_MAX, SHORT_TITLE_WORDS } from "@shared/taskTitle";
import { Type } from "../../../local/typebox.ts";
import { seatTool } from "../axi/appToolWords";
import { CAPTAIN_WAIT_WORDS } from "../prompts/captainWait";
import { START_DIRECTION_HOLDS } from "../prompts/startDirection";
import { ANSWER_WHOLE_MAX_CHARACTERS } from "../../../local/core/session/answerFiles.ts";
import {
  stringEnum,
} from "../../../local/core/session/tools.ts";
import {
  TASK_QUERY_DEFAULT_LIMIT,
  TASK_QUERY_MAX_LIMIT,
} from "../tasks/taskQuery";
import { type TaskListRow, type TaskQueryRow, taskListRow } from "../../../local/core/tasks/taskQuery.ts";
import {
  CONSTRAINTS_PARAM,
  PLACEMENT_REQUIREMENTS_PARAM,
  RESULT_SCHEMA_PARAM,
} from "./crewTools";


const PRIORITY = Type.Optional(
  Type.Integer({
    minimum: 0,
    maximum: 3,
    description: "0 urgent, 1 high, 2 normal (default), 3 low; P0 to P3 name 0 to 3",
  }),
);

const START_POLICY_VALUES = ["when-ready", "on-request"] as const;

const START_POLICY = stringEnum(START_POLICY_VALUES, {
  description: `when-ready starts when blocks/holds clear. on-request (the default): no crewmate starts on it until update_task start_now. Leave a parent on request: its children do its work. For captain-requested waits (e.g. file for later), captain_stop true silences alarms until start; on a task with blocked_by, until those all close, when you hear it. ${CAPTAIN_WAIT_WORDS}`,
});


const TAGS_PARAM = Type.Array(Type.String(), {
  description:
    "Its project's tag names (project-tags): exactly these, an empty list none. Set only as the captain asks.",
});

/** A task's short title as every tool that writes a title asks for it (docs/task-record.md). */
export const SHORT_TITLE_DESCRIPTION = `Its name in at most ${SHORT_TITLE_WORDS} words and ${SHORT_TITLE_MAX} chars, in the title's language, where a label holds only a few words, such as "Bridge alpha". Write one with every title.`;


type HoldParam = {
  until?: string;
  reason: string;
  on_event?: { integration: string; event: string; filter?: Record<string, string> };
  on_update?: { version?: string };
};

export const TASKS_QUERY_TOOL_NAME = "tasks";

/**
 * The `tasks` query's contract, shared by the Firstmate, the supervision
 * session, and every crewmate (cards/tasks/agents P0, WI-4: the backlog is
 * readable by every agent, the way every engineer can read the tracker),
 * over Pi and over Claude's tool server alike.
 */
export const TASKS_QUERY_TOOL_DESCRIPTION = [
  "Beyond context: a list row is key, status, title, waiting line, hold and closing reason; a key read gives the rest.",
  "Key reads: reports with their whole asks, cards, choices, brief, checks/reviews, sessions, earlier attempt. Timeline and exact sources only with field: timeline.",
  "Resolution is facts; HANDOFF governs authorization.",
  "A key read is an overview: long fields are named with their length, one field read away; card_words is the newest card's words, card its markup.",
  "Identical card bodies appear once.",
  "card alone reads one card.",
].join(" ");

/**
 * A page fits the client's unconditional text band (docs/claude-client.md),
 * in characters and in UTF-8 bytes. INF-416 piece K: a longer by-key read
 * pages by field and offset instead of compressing. INF-133's 100,000-token
 * cap stays the outer limit and is not this band. It is the longest answer
 * a crewmate's tool hands its model whole, so a full page reaches the model
 * itself and never goes to a file (`serveAnswerFiles`).
 */
export const TASK_QUERY_PAGE_CHARACTERS = ANSWER_WHOLE_MAX_CHARACTERS;

/**
 * INF-8684 fix 3: a by-key read keeps each field up to this many characters
 * and names a longer one. The first mate's whole-record reads were a third
 * of what filled its context between folds, and the long parts - brief,
 * reports, outcome, card - were rarely used, so each is one field read away.
 */
export const TASK_OVERVIEW_FIELD_CHARACTERS = 1_000;
/**
 * Kept at any length while the read fits: the captain's closing choice and
 * answers (INF-439: a hidden answer was missed) and a plan's declared parts,
 * which a builder's goal is written from.
 */
const OVERVIEW_KEEPS = new Set(["resolution", "plan_parts"]);
const OVERVIEW_NOTE =
  "An overview: each field below is one read away with field; nextOffset continues it.";
const LIST_NOTE =
  "This list does not fit one read. Narrow it with status, text, parent or a smaller limit.";

type FieldAs = "text" | "json";

type OmittedField = { field: string; as: FieldAs; length: number };
/** What a named field holds, said beside its length when its name alone does not. */
type FieldRoles = Readonly<Record<string, string>>;

function resultHeading(count: number, total: number): string {
  return `${count} of ${total} matching task${total === 1 ? "" : "s"}:\n`;
}

function fitsPage(text: string): boolean {
  return (
    text.length <= TASK_QUERY_PAGE_CHARACTERS &&
    Buffer.byteLength(text) <= TASK_QUERY_PAGE_CHARACTERS
  );
}

/** A string field is its own text. Any other field is JSON, so an offset is stable. */
export function taskFieldBody(value: unknown): { as: FieldAs; text: string } {
  if (typeof value === "string") return { as: "text", text: value };
  return { as: "json", text: JSON.stringify(value) };
}

/**
 * The row with its longest fields named instead of shown: every field over
 * `longest` characters, then the longest that remain until the read fits.
 */
function renderOversizedRow(
  head: string,
  row: TaskQueryRow,
  note: string,
  longest: number,
  keeps: ReadonlySet<string>,
  roles: FieldRoles,
): string {
  const omitted: OmittedField[] = [];
  const kept: Record<string, unknown> = { ...row };
  const render = (): string => {
    const lines = omitted.map(
      (item) =>
        `${item.field} as ${item.as}, ${item.length} characters${roles[item.field] ? `, ${roles[item.field]}` : ""}`,
    );
    return `${head}${note}\n${lines.join("\n")}${lines.length ? "\n" : ""}${JSON.stringify([kept], null, 2)}`;
  };
  const sizes = Object.keys(row)
    .map((field) => ({
      field,
      length: taskFieldBody(row[field as keyof TaskQueryRow]).text.length,
    }))
    .sort((a, b) => b.length - a.length || a.field.localeCompare(b.field));
  const omit = (field: string) => {
    const body = taskFieldBody(kept[field]);
    omitted.push({ field, as: body.as, length: body.text.length });
    delete kept[field];
  };
  for (const { field, length } of sizes) {
    if (length > longest && !keeps.has(field)) omit(field);
  }
  for (const { field } of sizes) {
    if (fitsPage(render())) break;
    if (Object.hasOwn(kept, field)) omit(field);
  }
  omitted.sort((a, b) => a.field.localeCompare(b.field));
  return render();
}

/**
 * A list as tool text: each row's key, status, title, waiting line, hold
 * and closing reason (`taskListRow`), so a page of the largest limit still fits.
 */
export function renderTasksList(result: { rows: TaskQueryRow[]; total: number }): string {
  if (result.rows.length === 0) return "No tasks match.";
  const rows: TaskListRow[] = result.rows.map(taskListRow);
  const text = resultHeading(rows.length, result.total) + JSON.stringify(rows, null, 2);
  return fitsPage(text) ? text : resultHeading(rows.length, result.total) + LIST_NOTE;
}

/** A by-key read: the row's short fields, and each longer one named with its length. */
export function renderTaskOverview(result: { rows: TaskQueryRow[]; total: number }): string {
  const row = result.rows[0];
  if (!row) return "No tasks match.";
  const head = resultHeading(1, result.total);
  const offerInCard = closingOfferInCard(row);
  const keeps = offerInCard ? new Set([...OVERVIEW_KEEPS, "card_words"]) : OVERVIEW_KEEPS;
  const long = Object.entries(row).some(
    ([field, value]) =>
      !keeps.has(field) &&
      value !== undefined &&
      taskFieldBody(value).text.length > TASK_OVERVIEW_FIELD_CHARACTERS,
  );
  const whole = head + JSON.stringify([row], null, 2);
  if (!long && fitsPage(whole)) return whole;
  return renderOversizedRow(
    head,
    row,
    OVERVIEW_NOTE,
    TASK_OVERVIEW_FIELD_CHARACTERS,
    keeps,
    offerInCard ? OFFER_IN_CARD : {},
  );
}

/**
 * A closing offer whose body is the newest card carries no body of its own
 * (`taskResolutionBody`). The offer is what the captain chose from, so its
 * words stay in the overview like the rest of the closing resolution while
 * the read fits. In INF-8711's live evaluation a first mate given only the
 * offer's actions, with its body named one read away even as the closing
 * offer, started the continuation without reading it in three of three runs.
 */
function closingOfferInCard(row: TaskQueryRow): boolean {
  const offer = row.resolution?.offer;
  return offer !== undefined && !Object.hasOwn(offer, "body") && row.card !== undefined;
}

const OFFER_IN_CARD: FieldRoles = {
  card: "the closing offer's body as markup",
  card_words: "the closing offer's body as words",
};

/** One field of a by-key row, from a 1-based character offset. nextOffset continues. */
export function renderTasksFieldPage(row: TaskQueryRow, field: string, offset: number): string {
  if (!Object.hasOwn(row, field)) {
    return `No field "${field}". Fields: ${Object.keys(row).join(", ")}.`;
  }
  const body = taskFieldBody(row[field as keyof TaskQueryRow]);
  const past = body.text.length === 0 ? offset > 1 : offset > body.text.length;
  if (past) return `offset ${offset} is past field ${field} (length ${body.text.length}).`;
  let low = offset - 1;
  let high = body.text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const next = mid < body.text.length ? offset + (mid - (offset - 1)) : null;
    const text =
      fieldPageHeader(field, body.as, offset, next, body.text.length) +
      body.text.slice(offset - 1, mid);
    if (fitsPage(text)) low = mid;
    else high = mid - 1;
  }
  if (low < offset && body.text.length >= offset) {
    throw new Error("A task field page header does not fit");
  }
  const next = low < body.text.length ? offset + (low - (offset - 1)) : null;
  return (
    fieldPageHeader(field, body.as, offset, next, body.text.length) +
    body.text.slice(offset - 1, low)
  );
}

function fieldPageHeader(
  field: string,
  as: FieldAs,
  offset: number,
  nextOffset: number | null,
  length: number,
): string {
  return `field ${field} as ${as}, offset ${offset}, nextOffset ${nextOffset ?? "none"}, length ${length}\n`;
}

/** What every `tasks` query takes, the Firstmate's and a crewmate's alike. */
const TASKS_QUERY_PARAMETERS = {
  project: Type.Optional(Type.String({ description: "A project key" })),
  status: Type.Optional(
    stringEnum(["open", "active", "done", "dropped", "live", "closed"], {
      description: "live = open, active; closed = done, dropped",
    }),
  ),
  key: Type.Optional(Type.String({ description: "One task by key or id" })),
  field: Type.Optional(
    Type.String({
      description:
        "By-key read: one field to page. A string is its text; other fields are JSON. Requires key.",
    }),
  ),
  offset: Type.Optional(
    Type.Integer({
      minimum: 1,
      description: "1-based character offset in that field; requires field. nextOffset continues.",
    }),
  ),
  text: Type.Optional(Type.String({ description: "Substring over title and goal" })),
  tag: Type.Optional(
    Type.String({
      description:
        "Key read: a regular expression; first_tag names the earliest matching tag holding the merge.",
    }),
  ),
  parent: Type.Optional(Type.String({ description: "List the children of this task" })),
  side_effect: Type.Optional(
    Type.Boolean({
      description:
        "true lists only side-effect tasks, which wait to act when work ends; false none",
    }),
  ),
  // A commands session reads this description as --limit's placeholder (64 characters at most):
  // shown only <limit>, sessions sent 1,200 and 200,000 and were refused.
  limit: Type.Optional(
    Type.Integer({
      minimum: 1,
      maximum: TASK_QUERY_MAX_LIMIT,
      description: `Task-list rows per page: 1 to ${TASK_QUERY_MAX_LIMIT}, default ${TASK_QUERY_DEFAULT_LIMIT}`,
    }),
  ),
  card: Type.Optional(Type.String()),
};


/** The `tasks` query also lists projects and their folders (INF-1217). */
const PROJECTS_PARAMETER = Type.Optional(Type.Boolean({ description: "List project folders" }));


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 245
  {
    name: "create_task",
    label: "Create task",
    description: [
      "File, add, note or backlog without starting, including saved plans, waits and containers.",
      "when-ready can start now; declare blocked_by. Basis checked at start.",
      "When its close ends held work's wait, link_tasks blocks from it to that work this turn and lift the hold that named it; a hold's reason wakes nothing.",
    ].join(" "),
    parameters: Type.Object({
      title: Type.String({
        description:
          'Sentence-case title saying what it does (max 64 chars), such as "Ship the bridge to alpha", not its place in a plan.',
      }),
      short_title: Type.Optional(Type.String({ description: SHORT_TITLE_DESCRIPTION })),
      goal: Type.String({ description: "As spawn_crewmate's goal." }),
      user_words: Type.Optional(Type.String({ description: "As spawn_crewmate's user_words." })),
      constraints: Type.Optional({
        ...CONSTRAINTS_PARAM,
        description: "As spawn_crewmate's constraints.",
      }),
      delivery_note: Type.Optional(
        Type.String({ description: "As spawn_crewmate's delivery_note." }),
      ),
      repo_id: Type.Optional(
        Type.String({
          description: "Registered repo id from context; omitted child inherits parent's",
        }),
      ),
      parent: Type.Optional(Type.String({ description: "Parent task (id or key)" })),
      blocked_by: Type.Optional(
        Type.Array(Type.String(), {
          description: "Prerequisite ids/keys. Required for when-ready; [] declares none.",
        }),
      ),
      start_policy: Type.Optional(START_POLICY),
      // What it records is said on start_policy, so it is served bare.
      captain_stop: Type.Optional(Type.Boolean()),
      priority: PRIORITY,
      ongoing: Type.Optional(Type.Boolean({ description: "As spawn_crewmate shape.ongoing." })),
      intelligence: Type.Optional(stringEnum(["low", "medium", "high", "premium"])),
      kind: Type.Optional(stringEnum([...CLASSIFIABLE_KINDS, "unclear"])),
      basis: Type.Optional(Type.String({ description: "As spawn_crewmate's shape.basis." })),
      placement_requirements: Type.Optional({
        ...PLACEMENT_REQUIREMENTS_PARAM,
        description:
          "Declare systems, chips, exact programs and admission profile. Omitted platforms inherit home. Never infer portability or tools from keywords or relax project requirements.",
      }),
      internal_step: Type.Optional(
        Type.Boolean({
          description: "As spawn_crewmate's shape.internal_step.",
        }),
      ),
      doer: Type.Optional(
        stringEnum(["firstmate"], {
          description:
            "firstmate assigns it to you, for work only you can do with your own tools, such as a change in the app: its start (start_now, the captain's Start, or blocked_by closing for when-ready) hands it to you and no crewmate starts on it. Omit for crew work.",
        }),
      ),
      // Their rule is said once, in the served sequences guide (INF-799).
      result_schema: Type.Optional(RESULT_SCHEMA_PARAM),
      branch_from: Type.Optional(Type.String()),
      merge_from: Type.Optional(Type.Array(Type.String())),
      start_at_approval: Type.Optional(
        Type.String({
          description:
            "The blocked_by task whose approved merge version starts this task, when several could.",
        }),
      ),
      needs_merge: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "The blocked_by tasks it needs merged, not only approved, such as for a release.",
        }),
      ),
      side_effect: Type.Optional(
        Type.Boolean({
          description:
            "True when its only job is an outside action that waits on work, such as closing a work item. Its waits: the outside-actions guide.",
        }),
      ),
      moment: Type.Optional(
        stringEnum(["tag", "merge"], {
          description:
            "A side_effect task's moment, tag or merge. Their rules: the outside-actions guide.",
        }),
      ),
      // The object's fields are a plan part's waits_for, spelled on emit_card's parts.
      waits_for: Type.Optional(
        Type.Unsafe<Record<string, unknown>>({
          type: "object",
          additionalProperties: true,
          description:
            "A side_effect task's outside event instead of a moment, such as a deploy run: {integration, event, filter?, why}, as a plan part's waits_for.",
        }),
      ),
      moment_tag: Type.Optional(
        Type.String({
          description:
            "With moment tag: a regular expression the tag's name must match, such as ^v[0-9]; never a predicted tag name. Refused when it does not compile.",
        }),
      ),
      unsafe_data_reader: Type.Optional(
        Type.Boolean({ description: "As spawn_crewmate's shape.unsafe_data_reader." }),
      ),
      branch: Type.Optional(Type.String({ description: "As spawn_crewmate's branch." })),
      into: Type.Optional(Type.String({ description: "As spawn_crewmate's into." })),
      tags: Type.Optional(TAGS_PARAM),
    }),
  },
  // upstream line 429
  {
    name: "update_task",
    label: "Update task",
    description: [
      "Edit tasks; only unstarted open work can change project.",
      "Only captain-requested start_again replaces dropped work, keeping saved work/waits and returning a new key.",
      "Drop with drop true and reason; confirm true also supersedes open children. Use replaced_by for replacement, including a required action another task already does; settle_task for started work.",
      "start_now applies edits first, stops on refusals, and starts queued work on an available model despite allowance waits.",
      "A rejected result is the escalation guide's.",
      "Explicit captain requests alone authorize delivery/autonomy/rigor/decision_cards edits; don't re-ask. Project resets overrides, omission keeps them. Policy edits never start/restart work.",
      "Local Careful = Default; keep request. No silent PR close or fallback without access. Ask only unclear task/scope/consent; refusals name blockers.",
    ].join(" "),
    parameters: Type.Object({
      task: Type.String({ description: "The task id or key" }),
      title: Type.Optional(Type.String({ description: "As create_task's title." })),
      short_title: Type.Optional(
        Type.String({
          description:
            "As create_task's short_title. A new title without one drops the old short title.",
        }),
      ),
      goal: Type.Optional(Type.String({ description: "New goal, one sentence" })),
      priority: Type.Optional(
        Type.Integer({ minimum: 0, maximum: 3, description: "As create_task's priority." }),
      ),
      // What each policy means is said once, on create_task's start_policy.
      start_policy: Type.Optional(
        stringEnum(START_POLICY_VALUES, {
          description:
            "As create_task's start_policy. on-request parks started work: stops the turn, keeps work; only start_now wakes it. Give a reason for a captain-requested pause or a stall blocker no steer can change; never steer it to stay idle.",
        }),
      ),
      // What it records is said on start_policy, so it is served bare.
      captain_stop: Type.Optional(Type.Boolean()),
      // What [] declares is said once, on create_task's blocked_by.
      blocked_by: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "As create_task's blocked_by, required for when-ready. Adds any not yet linked; never removes.",
        }),
      ),
      parent: Type.Optional(Type.String({ description: "Parent id/key; empty clears" })),
      project: Type.Optional(
        Type.String({
          description: "Destination project key: backlog, or tasks with projects",
        }),
      ),
      repository: Type.Optional(
        Type.String({
          description:
            "With project: repository name if several. Alone: same-project move (task-settings guide).",
        }),
      ),
      basis: Type.Optional(
        Type.String({
          description: "Set plan/spec task (key or id) on unstarted open work; empty clears it.",
        }),
      ),
      internal_step: Type.Optional(
        Type.Boolean({
          description:
            "As spawn_crewmate's shape.internal_step, on open work before start (e.g. unasked filing).",
        }),
      ),
      result_schema: Type.Optional(RESULT_SCHEMA_PARAM),
      branch_from: Type.Optional(Type.String()),
      merge_from: Type.Optional(Type.Array(Type.String())),
      branch: Type.Optional(
        Type.String({
          description: "As spawn_crewmate's branch, pre-start; empty clears.",
        }),
      ),
      into: Type.Optional(
        Type.String({ description: "As spawn_crewmate's into, pre-start; empty clears." }),
      ),
      start_at_approval: Type.Optional(
        Type.String({
          description: "As create_task's start_at_approval, before start; empty clears it.",
        }),
      ),
      needs_merge: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "As create_task's needs_merge, before start; replaces the list, empty clears.",
        }),
      ),
      side_effect: Type.Optional(
        Type.Boolean({ description: "As create_task's side_effect, before start." }),
      ),
      moment: Type.Optional(
        stringEnum(["tag", "merge"], {
          description: "As create_task's moment, before start.",
        }),
      ),
      moment_tag: Type.Optional(
        Type.String({ description: "As create_task's moment_tag, before start; empty clears it." }),
      ),
      program_bound: Type.Optional(Type.Integer()),
      crew_speed: Type.Optional(
        Type.Union([stringEnum(["standard", "fast", "ultrafast"]), Type.Null()], {
          description:
            "Captain-only crew/summary speed next request; null inherits Models. Its rules: the task-settings guide.",
        }),
      ),
      override_model_id: Type.Optional(
        Type.String({
          description:
            "As spawn_crewmate.shape.override_model_id; switching and clearing: task-settings guide.",
        }),
      ),
      unstick: Type.Optional(
        stringEnum(["restart", "move"], {
          description:
            "Provider-stuck or crash-held tasks, or restart for one whose conversation is full: restart continues in a fresh conversation; move takes the app's pick on another provider.",
        }),
      ),
      refusal: Type.Optional(
        Type.String({
          maxLength: 2000,
          description:
            "With unstick move, on any started task whose report you read as its provider refusing the account (a suspension, a disabled service): the provider's words, quoted. What it holds: the delivery guide.",
        }),
      ),
      reasoning: Type.Optional(
        Type.Union([stringEnum(reasoningChoiceSchema.options), Type.Null()], {
          description: "Captain-named starting effort for open work; null inherits Models.",
        }),
      ),
      delivery: Type.Optional(
        stringEnum(["direct-pr", "local-only", "project"], {
          description: "The captain's requested delivery",
        }),
      ),
      autonomy: Type.Optional(
        stringEnum(["on", "off", "project"], {
          description: "on: the captain permits self-merging; off: asks first",
        }),
      ),
      decision_cards: Type.Optional(
        stringEnum(["ask", "recommend", "choose", "project"], {
          description:
            "The captain's Decision cards for this task alone; what each does: the task-settings guide.",
        }),
      ),
      rigor: Type.Optional(
        stringEnum(["quick", "standard", "reviewed", "project"], {
          description: "The captain's requested care",
        }),
      ),
      placement_requirements: Type.Optional(
        Type.Union([Type.Object({}, { additionalProperties: true }), Type.Null()], {
          description: "As create_task's placement_requirements; null resets.",
        }),
      ),
      runs_on: Type.Optional(
        Type.String({
          description:
            "Before start, for task and parts: computer name/id, this-mac, automatic, or project to reset. Automatic's order: task-settings guide. Name a computer only when the captain names one for this task or crew reports a need; a direction about where or when work runs keeps automatic, which follows it unless the directions served say it reads no hours now.",
        }),
      ),
      direction: Type.Optional(
        Type.String({
          description: `Record the standing direction id (d:...) behind this edit. While the merge decision use is on, autonomy on from a direction is taken only before the task starts, and only from a direction heard from the captain that lets a kind of work merge on its own, when this task is that kind from the start, such as a fix for a broken main or a held batch, or a file split. Leave a kind only the finished change can show, such as tests only, to the merge offer. ${START_DIRECTION_HOLDS}`,
        }),
      ),
      direction_item: Type.Optional(
        Type.String({
          maxLength: 20,
          description: "With direction: the number of its item naming this task's kind, such as 1.",
        }),
      ),
      // What start_again and start_now do is said once, in the description above.
      start_again: Type.Optional(Type.Boolean()),
      start_now: Type.Optional(Type.Boolean()),
      from: Type.Optional(
        Type.String({
          description:
            "With autonomy or start_now on a task its crew stopped: where the captain's words for this edit or start are (as override's from); omit for this turn's, or pass reason naming how what the stop waited for cleared instead.",
        }),
      ),
      // The description says how to drop a task (drop true with reason), and the
      // refusal says a drop needs its reason, so drop is served bare.
      drop: Type.Optional(Type.Boolean()),
      correct_required_action: Type.Optional(
        Type.Boolean({
          description:
            "Captain reports a mistaken confirmation: reopen its durable operation, keeping history. Cancel unneeded actions with drop and reason; never confirm them.",
        }),
      ),
      start_plan: Type.Optional(
        Type.Object(
          {
            // The served schema stays open; the host parses each change (`planChangesSchema`).
            changes: Type.Optional(
              Type.Unsafe<PlanChange[]>({
                type: "array",
                items: { type: "object", additionalProperties: true },
              }),
            ),
            careful: Type.Optional(Type.Array(Type.String())),
          },
          {
            description:
              "On an approved plan's key: files every part and step its card declared, as the start-plan guide says.",
          },
        ),
      ),
      revise_required_action: Type.Optional(
        Type.Object(
          {
            source: Type.String(),
            action_id: Type.String(),
            expected_generation: Type.Integer({ minimum: 0 }),
            patch: Type.Object({
              title: Type.Optional(Type.String()),
              consequence: Type.Optional(Type.String()),
              instructions: Type.Optional(Type.Array(Type.String())),
              criterion: Type.Optional(Type.String()),
            }),
            reason: Type.String(),
            operation_id: Type.String(),
            same_action: Type.Boolean(),
          },
          {
            description: "Correct a required action's verified-wrong words; it reopens nothing.",
          },
        ),
      ),
      cost_limit: Type.Optional(
        Type.String({
          description: "Captain's words only; its form: the task-settings guide.",
        }),
      ),
      // The captain's pin (INF-3127), served bare: the name says it, and the
      // refusal says it goes alone.
      pinned: Type.Optional(Type.Boolean()),
      tags: Type.Optional({ ...TAGS_PARAM, description: "As create_task's tags." }),
      withdraw_merge: Type.Optional(
        Type.Boolean({
          description: "Only on the captain's words: withdraw their merge click; keep work.",
        }),
      ),
      raise_put_off: Type.Optional(
        Type.Boolean({
          description: "Captain's words: raise the put-off card now.",
        }),
      ),
      // The delivery guide spells the object's fields and the run below refuses
      // a missing one by name, so the served schema stays open.
      hold: Type.Optional(
        Type.Unsafe<HoldParam | null>({
          anyOf: [{ type: "object", additionalProperties: true }, { type: "null" }],
          description:
            "Hold started idle work for time, an outside event or an app update no message can speed. Fields, wake rules and when a wait is a link instead: the delivery guide. null lifts it.",
        }),
      ),
      take_back_yes: Type.Optional(
        Type.String({
          description: "Captain's words: card id of an allowed yes",
        }),
      ),
      override: Type.Optional(
        Type.Object(
          {
            // Every kind, so one the override cannot pass is refused in its
            // own words below rather than by the schema (INF-762).
            holds: Type.Array(stringEnum(HOLD_KINDS)),
            until: stringEnum(["version", "task"]),
            from: Type.Optional(Type.String()),
          },
          {
            description:
              "Captain's words (this turn's; or from: a card id, their reply or click there; crewmate-tab; standing, the recorded words, to add holds; or a heard direction of the task's project or everywhere by d: id, on any turn, ending when it is revised or retired) pass soft holds you judge, until as they mean, even unrefused; empty holds takes it back.",
          },
        ),
      ),
      reason: Type.Optional(
        Type.String({
          description:
            "Why it drops (if another task did or holds the work, covered by its key), why on-request parks started work, or, when policies end the captain's merge click on a card, why, written in that card's thread as your line.",
        }),
      ),
      confirm: Type.Optional(
        Type.Boolean({
          description: "After the captain chooses, required to drop a parent with open children",
        }),
      ),
      replaced_by: Type.Optional(
        Type.String({
          description: "With drop: task (key or id) doing its work",
        }),
      ),
      verdict: Type.Optional(
        Type.String({
          description:
            "One line for a filing left for the captain's Start: why it waits for their Start and what waiting costs. The captain reads it on its Backlog row. Empty clears.",
        }),
      ),
    }),
  },
  // upstream line 997
  {
    name: "link_tasks",
    label: "Link tasks",
    description: [
      "Record a typed edge between tasks (ids or keys). blocks: `to` neither starts nor merges",
      "until `from` closes, except on batched pull requests as your wait rule says, and a cycle is refused as text.",
      "related: work neither task is waiting on.",
      "discovered-from: `from` was found while doing `to`. replaced-by, for every move of work to another task (drop, takeover, fresh task): `to` does `from`'s work now: `from`'s waits",
      "and those on it move to `to`. remove true unlinks.",
    ].join(" "),
    parameters: Type.Object({
      from: Type.String({ description: "Edge's starting task (id or key)" }),
      to: Type.String({ description: "Edge's target task (id or key)" }),
      type: stringEnum(["blocks", "related", "discovered-from", "replaced-by"]),
      remove: Type.Optional(Type.Boolean()),
    }),
  },
  // upstream line 1594
  {
  name: TASKS_QUERY_TOOL_NAME,
  label: "Tasks",
  description: TASKS_QUERY_TOOL_DESCRIPTION,
  parameters: Type.Object({
    ...TASKS_QUERY_PARAMETERS,
    projects: PROJECTS_PARAMETER,
    skip: Type.Optional(
      Type.Integer({
        minimum: 0,
        description: "Skip this many task-list rows.",
      }),
    ),
    // A list's More line names `next` with its value, so it needs no description.
    next: Type.Optional(Type.String()),
  }),
  },
];

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 1462
  fieldNeedsKey: () =>
      "field and offset apply only with a key.",
  // upstream line 1465
  offsetNeedsField: () =>
      "offset applies only with a field.",
  // upstream line 229
  waitsUndeclared: ({ verb }: { verb: string }) =>
    `Nothing was ${verb}. Queued work must declare blocked_by in this call, as ${seatTool("create_task")}'s blocked_by says.`,
  // upstream line 882
  dropNeedsReason: () =>
        "reason is required when dropping a task.",
};
