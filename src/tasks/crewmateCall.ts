// The calls of `pomade-crew-task`, a crewmate's command: Infinitary's `report`, `note_progress`, `file_followup`
// and `tasks`, each with the fields Crew has something behind.

import type { JsonSchema } from "../cards/callShape.ts";
import { TASK_AXI_COMMAND } from "../process/ported/core/axi/appToolRegistry.ts";
import { FOLLOWUP_AFTER_MERGE_RULE, PORTED_TOOLS as CREWMATE_TOOLS } from "../process/ported/core/pi/crewmateTaskTools.ts";
import { PORTED_TOOLS as TASK_TOOLS } from "../process/ported/core/pi/taskTools.ts";
import type { ToolData } from "../process/tools/types.ts";
import { fieldOf, toolNamed, without } from "./portedTool.ts";

/** The command's name, as the ported texts call it; the manifest declares it. */
export const CREWMATE_COMMAND = TASK_AXI_COMMAND;

type ToolCall = { readonly name: string; readonly description: string; readonly parameters: JsonSchema };

/** The tool's call with these of its fields; one Crew does nothing with is left out, so nobody relies on it. */
function callOf(tool: ToolData, names: readonly string[], description: string, changed: Record<string, JsonSchema> = {}): ToolCall {
  const { required } = tool.parameters as JsonSchema;
  return {
    name: tool.name,
    description,
    parameters: {
      type: "object",
      additionalProperties: false,
      ...(required ? { required } : {}),
      properties: Object.fromEntries(names.map((name) => [name, changed[name] ?? fieldOf(tool, name)])),
    },
  };
}

/** A field in fewer words: its description without a passage. */
const shorter = (field: JsonSchema, from: string, to?: string): JsonSchema => ({ ...field, description: without(field.description ?? "", from, to).trim() });

const REPORT = toolNamed("report", CREWMATE_TOOLS);
export const REPORT_CALL = callOf(
  REPORT,
  ["text", "summary", "waiting_on_captain", "check_back", "waits_on", "stop", "finished", "needs_firstmate", "result"],
  // Crew merges nothing by itself.
  without(REPORT.description, "Autonomy on:", "needs_firstmate, waiting_for"),
  {
    // There is no backlog a stopped task goes to, nor a start that takes it from there.
    stop: shorter(fieldOf(REPORT, "stop"), ": your task (a reviewer", ". Never for an ordinary wait"),
    // The field `responses` is not offered.
    needs_firstmate: shorter(fieldOf(REPORT, "needs_firstmate"), "Requested answers use responses"),
  },
);

const PROGRESS = toolNamed("note_progress", CREWMATE_TOOLS);
export const PROGRESS_CALL = callOf(PROGRESS, ["text", "plan"], PROGRESS.description);
export const PLAN_FIELD = fieldOf(PROGRESS, "plan");

const FOLLOWUP = toolNamed("file_followup", CREWMATE_TOOLS);
export const FOLLOWUP_CALL = callOf(
  FOLLOWUP,
  ["title", "short_title", "goal", "why", "blocks_me", "test_failure", "test_path"],
  // A merge card's later steps and the takeover of a branch are not in Crew.
  without(FOLLOWUP.description, FOLLOWUP_AFTER_MERGE_RULE, "Set blocks_me only"),
);

const TASKS = toolNamed("tasks", TASK_TOOLS);
export const TASKS_CALL = callOf(
  TASKS,
  ["key", "field", "offset", "project", "status", "text", "limit"],
  // A task's record holds no cards yet.
  `${without(without(TASKS.description, "Resolution is facts", "A key read is an overview"), "; card_words is")}.`,
);
