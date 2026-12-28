// The calls a Group Leader makes on tasks, `create`, `update`, `link` and `settle`: Infinitary's `create_task`,
// `update_task`, `link_tasks` and `settle_task`, each with the fields Crew has something behind. The ported texts
// name them as verbs of `pomade-crew-task`; they are verbs of `pomade-crew` as well.

import type { JsonSchema } from "../cards/callShape.ts";
import { inSeatCommands } from "../process/ported/core/axi/appToolWords.ts";
import { PORTED_TOOLS as CREW_TOOLS } from "../process/ported/core/pi/crewTools.ts";
import { PORTED_TOOLS as TASK_TOOLS } from "../process/ported/core/pi/taskTools.ts";
import { callOf, fieldOf, toolNamed, without } from "./portedTool.ts";
import type { TaskDelivery, TaskRigor } from "./record.ts";
import type { StartParams } from "./api.ts";
import { START_CALL } from "./taskCall.ts";

export type StartPolicy = "when-ready" | "on-request";
export type LinkType = "blocks" | "related" | "discovered-from" | "replaced-by";
export type SettleMode = "merge-pr" | "land" | "discard" | "done";
export type DoneWhy = "answered" | "finished" | "released" | "carried_on" | "merged";

export type CreateParams = Omit<StartParams, "agent" | "main"> & { short_title?: string; blocked_by?: string[]; start_policy?: StartPolicy };
export type UpdateParams = {
  task: string;
  title?: string;
  short_title?: string;
  goal?: string;
  blocked_by?: string[];
  start_policy?: StartPolicy;
  result_schema?: Record<string, unknown>;
  rigor?: TaskRigor;
  delivery?: TaskDelivery;
  start_now?: boolean;
  drop?: boolean;
  reason?: string;
  replaced_by?: string;
} & Pick<StartParams, "intelligence" | "premium_ask" | "agent" | "main">;
export type LinkParams = { from: string; to: string; type: LinkType; remove?: boolean };
export type SettleParams = {
  task_id: string;
  mode: SettleMode;
  why?: DoneWhy;
  carried_by?: string;
  delivered_in?: string;
  evidence?: string;
  captain_words?: string;
  confirm?: boolean;
  closing_sentence?: string;
  direction?: string;
};

const says = (field: JsonSchema, description: string): JsonSchema => ({ ...field, description });
const own = (name: string): JsonSchema => {
  const field = START_CALL.parameters.properties?.[name];
  if (!field) throw new Error(`start has no field ${name}`);
  return field;
};

const CREATE = toolNamed("create_task", TASK_TOOLS);
const POLICY = fieldOf(CREATE, "start_policy");
export const CREATE_CALL = callOf(
  CREATE,
  ["title", "short_title", "goal", "user_words", "constraints", "delivery_note", "blocked_by", "start_policy", "intelligence", "premium_ask", "result_schema", "rigor", "delivery", "ticket", "project"],
  // The tool's text goes on about plans, containers and holds, which Crew does not have.
  "File work in this terminal's project without starting it. when-ready can start now; declare blocked_by.",
  {
    ...Object.fromEntries(["goal", "user_words", "constraints", "delivery_note", "intelligence", "premium_ask", "result_schema", "rigor", "delivery", "ticket", "project"].map((name) => [name, own(name)])),
    // Crew has no parent tasks and no alarms.
    start_policy: says(POLICY, inSeatCommands(without(POLICY.description ?? "", " Leave a parent on request"))),
  },
);

const UPDATE = toolNamed("update_task", TASK_TOOLS);
const created = (name: string): JsonSchema => CREATE_CALL.parameters.properties?.[name] ?? {};
export const UPDATE_CALL = callOf(
  UPDATE,
  ["task", "title", "short_title", "goal", "blocked_by", "start_policy", "result_schema", "intelligence", "premium_ask", "rigor", "delivery", "start_now", "agent", "main", "drop", "reason", "replaced_by"],
  "Edit a task, start one that is filed, or drop it. Drop with drop true and reason. Use replaced_by for replacement; settle_task for started work. start_now applies edits first, stops on refusals, and starts queued work.".replace("settle_task", inSeatCommands("settle_task")),
  {
    title: created("title"),
    short_title: says(created("short_title"), `${created("short_title").description ?? ""} A new title without one drops the old short title.`),
    blocked_by: says(fieldOf(UPDATE, "blocked_by"), "Prerequisite ids/keys, required for when-ready; [] declares none. Adds any not yet linked; never removes."),
    start_policy: created("start_policy"),
    result_schema: says(created("result_schema"), "A JSON Schema the result of the crewmate's report must fit, before the start; {} clears it"),
    intelligence: created("intelligence"),
    premium_ask: created("premium_ask"),
    rigor: created("rigor"),
    delivery: created("delivery"),
    start_now: says(fieldOf(UPDATE, "start_now"), "Start a crewmate on this filed task now"),
    agent: says(own("agent"), `With start_now: ${own("agent").description ?? ""}`),
    main: says(own("main"), `With start_now: ${own("main").description ?? ""}`),
    drop: says(fieldOf(UPDATE, "drop"), "Drop this task, which nobody has started; needs reason"),
    reason: says(fieldOf(UPDATE, "reason"), "Why it drops (if another task did or holds the work, covered by its key)"),
  },
);

const LINK = toolNamed("link_tasks", TASK_TOOLS);
// Crew merges no batches.
export const LINK_CALL = callOf(LINK, ["from", "to", "type", "remove"], without(LINK.description, ", except on batched pull requests", ", and a cycle is refused"), {
  type: says(fieldOf(LINK, "type"), "What the link says: blocks, `to` waits on `from`; related; discovered-from, `from` was found while doing `to`; replaced-by, `to` does the work of `from`"),
  remove: says(fieldOf(LINK, "remove"), "Take the link away"),
});

const SETTLE = toolNamed("settle_task", CREW_TOOLS);
export const SETTLE_CALL = callOf(
  SETTLE,
  ["task_id", "mode", "why", "carried_by", "delivered_in", "evidence", "captain_words", "confirm", "from", "closing_sentence", "direction"],
  [
    "Close a task: discard, done, or merge its work under a standing direction.",
    "discard removes unwanted work unmerged; never discard results.",
    "done closes it and names why: answered (an answer reported or handed on), finished (verified work with nothing to merge), released (you independently verified its delivery through an external release; evidence names it), carried_on (carried_by) or merged (delivered_in: a commit on main).",
    "Every close ends its crewmate. done keeps a branch with work that is not on main, and leaves its pull request open.",
    "Closing on your own, done holds for open decisions, waits and delivery proof: a report, no pull request of its own, and its work merged or named elsewhere. captain_words passes them all.",
    "merge-pr and land merge what its crewmate reported finished, for a group's first mate that names with direction the line the captain approved for it: read the change first and judge what the line asks, since code checks only the approval, the project and the ratings. Refused wherever the card's Merge would be. Without direction the captain merges, on the crewmate's merge card.",
  ].join(" "),
  {
    mode: says({ ...fieldOf(SETTLE, "mode"), enum: ["done", "discard", "merge-pr", "land"] }, "discard, done, or merge-pr and land, which merge under direction"),
    why: says(fieldOf(SETTLE, "why"), "For done: why it is done"),
    confirm: says(fieldOf(SETTLE, "confirm"), "Discard work that is not merged, after the captain chose"),
    delivered_in: says(fieldOf(SETTLE, "delivered_in"), "For merged: the commit on the main branch"),
    captain_words: says(fieldOf(SETTLE, "captain_words"), "For done on the captain's own words asking the close or saying the work is over, never thanks or an acknowledgement alone: those words"),
    from: { type: "string", description: "For a group's first mate, with captain_words or confirm: where the captain said or chose it, message:<id> or the id of the card they answered" },
    direction: { type: "string", description: "For merge-pr and land: the id of the standing direction, d:<id>, that lets this work merge without asking" },
    closing_sentence: says(fieldOf(SETTLE, "closing_sentence"), "Required except done answered or carried_on: one plain sentence for the captain on what became of the work and why"),
  },
);
