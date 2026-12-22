// The command that starts and follows crewmates, `pomade-crew`, and the call its `start` makes: the ported
// parameters of `spawn_crewmate` Crew has something behind, with the ticket and the agent, Crew's own.

import type { JsonSchema } from "../cards/callShape.ts";
import { CREW_AXI_COMMAND } from "../process/ported/core/axi/seatRegistry.ts";
import { PORTED_TOOLS as CREW_TOOLS, SHAPE_GROUP_DESCRIPTION } from "../process/ported/core/pi/crewTools.ts";
import { PORTED_TOOLS as TASK_TOOLS } from "../process/ported/core/pi/taskTools.ts";
import type { ToolData, ToolEntry } from "../process/tools/types.ts";

/** The command's name, as the ported texts call it; the manifest declares it. */
export const TASK_COMMAND = CREW_AXI_COMMAND;

/** The agent of Pomade's roster a crewmate is, unless the call names another. */
export const DEFAULT_AGENT = "claude";

function toolNamed(name: string, tools: readonly ToolEntry[]): ToolData {
  const found = tools.map((entry) => (typeof entry === "function" ? entry("commands") : entry)).find((tool) => tool.name === name);
  if (!found) throw new Error(`no ported tool is named ${name}`);
  return found;
}

const SPAWN = toolNamed("spawn_crewmate", CREW_TOOLS);

function fieldOf(tool: ToolData, name: string): JsonSchema {
  const field = (tool.parameters as JsonSchema).properties?.[name];
  if (!field) throw new Error(`the ported ${tool.name} has no field ${name}`);
  return field;
}

/** One rule of a group's description, which holds a line for each field: `<name>: <rule>`. */
function ruleOf(name: string, description: string): string {
  const line = description.split("\n").find((each) => each.startsWith(`${name}: `));
  if (line === undefined) throw new Error(`the group's description has no rule for ${name}`);
  return line.slice(name.length + 2);
}

/** `text` without the passage from `from` up to `to`, or to the end. */
function without(text: string, from: string, to?: string): string {
  const start = text.indexOf(from);
  const end = to === undefined ? text.length : text.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`the ported text has no passage from "${from}"`);
  return `${text.slice(0, start)}${text.slice(end)}`;
}

/** The passages on another project, the user's own panels and messages between turns name what Crew does not have. */
const description = `${without(without(SPAWN.description, "Pass repo_id", "Before security"), " Returns the task id")} The crewmate works in this terminal's project, in a worktree of its own.`;

const parameters: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "goal"],
  properties: {
    title: fieldOf(toolNamed("create_task", TASK_TOOLS), "title"),
    goal: fieldOf(SPAWN, "goal"),
    user_words: fieldOf(SPAWN, "user_words"),
    constraints: fieldOf(SPAWN, "constraints"),
    delivery_note: fieldOf(SPAWN, "delivery_note"),
    rigor: { ...fieldOf({ ...SPAWN, parameters: fieldOf(SPAWN, "shape") as ToolData["parameters"] }, "rigor_ask"), description: `${ruleOf("rigor_ask", SHAPE_GROUP_DESCRIPTION)} standard unless given.` },
    ticket: { type: "string", description: "The Owner's ticket this work serves, as the project names it, such as QUIZ-T-12" },
    agent: { type: "string", description: `The id of the agent in Pomade's roster to start, ${DEFAULT_AGENT} unless given; its profile must have Full autonomy on` },
  },
};

export const START_CALL = { name: SPAWN.name, description, parameters } as const;
