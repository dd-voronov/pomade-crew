// The calls of `pomade-crew-task`, a crewmate's command: Infinitary's `report`, `note_progress`, `file_followup`
// and `tasks`, each with the fields Crew has something behind.

import type { JsonSchema } from "../cards/callShape.ts";
import { TASK_AXI_COMMAND } from "../process/ported/core/axi/appToolRegistry.ts";
import { FOLLOWUP_AFTER_MERGE_RULE, PORTED_TOOLS as CREWMATE_TOOLS } from "../process/ported/core/pi/crewmateTaskTools.ts";
import { PORTED_TOOLS as TASK_TOOLS } from "../process/ported/core/pi/taskTools.ts";
import { RISK_DIMENSIONS, RISK_LEVELS, RISK_WHY_MAX, RISK_WORDS } from "../process/ported/shared/risk.ts";
import { callOf, fieldOf, toolNamed, without } from "./portedTool.ts";

/** The command's name, as the ported texts call it; the manifest declares it. */
export const CREWMATE_COMMAND = TASK_AXI_COMMAND;

/** A field in fewer words: its description without a passage. */
const shorter = (field: JsonSchema, from: string, to?: string): JsonSchema => ({ ...field, description: without(field.description ?? "", from, to).trim() });

/** Every rating may be left out: one that is there says something, and one that is not is never taken for low. */
const RISK_FIELD: JsonSchema = {
  type: "object",
  additionalProperties: false,
  description: `With finished, and with no merge card: the risk of your change, for a merge under a standing direction. Each of ${RISK_DIMENSIONS.join(", ")} as {level, why}: low, medium or high, and one plain line of at most ${RISK_WHY_MAX} characters. Rate the change itself. ${RISK_DIMENSIONS.map((name) => `${name}: ${RISK_WORDS[name].ask} (low ${RISK_WORDS[name].levels.low}; high ${RISK_WORDS[name].levels.high})`).join(". ")}. Leave out what you cannot tell: it counts as not known.`,
  properties: Object.fromEntries(
    RISK_DIMENSIONS.map((name) => [name, { type: "object", additionalProperties: false, required: ["level", "why"], properties: { level: { type: "string", enum: RISK_LEVELS }, why: { type: "string" } } }]),
  ),
};

const REPORT = toolNamed("report", CREWMATE_TOOLS);
export const REPORT_CALL = callOf(
  REPORT,
  ["text", "summary", "waiting_on_captain", "check_back", "waits_on", "stop", "finished", "needs_firstmate", "result", "risk"],
  // Crew merges nothing by itself.
  without(REPORT.description, "Autonomy on:", "needs_firstmate, waiting_for"),
  {
    // There is no backlog a stopped task goes to, nor a start that takes it from there.
    stop: shorter(fieldOf(REPORT, "stop"), ": your task (a reviewer", ". Never for an ordinary wait"),
    // The field `responses` is not offered.
    needs_firstmate: shorter(fieldOf(REPORT, "needs_firstmate"), "Requested answers use responses"),
    risk: RISK_FIELD,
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
