// The command that starts and follows crewmates, `pomade-crew`, and the call its `start` makes: the ported
// parameters of `spawn_crewmate` Crew has something behind, with the ticket and the agent, Crew's own.

import type { JsonSchema } from "../cards/callShape.ts";
import { CREW_AXI_COMMAND } from "../process/ported/core/axi/seatRegistry.ts";
import { PORTED_TOOLS as CREW_TOOLS, SHAPE_GROUP_DESCRIPTION } from "../process/ported/core/pi/crewTools.ts";
import { PORTED_TOOLS as TASK_TOOLS } from "../process/ported/core/pi/taskTools.ts";
import type { ToolData } from "../process/tools/types.ts";
import type { MainChoice } from "./api.ts";
import { DEFAULT_LEVEL } from "./models.ts";
import { DELIVERIES } from "./record.ts";
import { fieldOf, toolNamed, without } from "./portedTool.ts";

/** The command's name, as the ported texts call it; the manifest declares it. */
export const TASK_COMMAND = CREW_AXI_COMMAND;

/** The agent of Pomade's roster that is taken first, when nothing tells which has the most room. */
export const DEFAULT_AGENT = "claude";

const MAIN_CHOICES: readonly MainChoice[] = ["pull", "as-is"];

const SPAWN = toolNamed("spawn_crewmate", CREW_TOOLS);

const SHAPE = { ...SPAWN, parameters: fieldOf(SPAWN, "shape") as ToolData["parameters"] };

/** One rule of a group's description, which holds a line for each field: `<name>: <rule>`. */
function ruleOf(name: string, description: string): string {
  const line = description.split("\n").find((each) => each.startsWith(`${name}: `));
  if (line === undefined) throw new Error(`the group's description has no rule for ${name}`);
  return line.slice(name.length + 2);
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
    result_schema: { ...fieldOf(SPAWN, "result_schema"), description: "A JSON Schema the result of the crewmate's report must fit; its brief prints it" },
    rigor: { ...fieldOf(SHAPE, "rigor_ask"), description: `${ruleOf("rigor_ask", SHAPE_GROUP_DESCRIPTION)} The project's own unless given, which is standard until the captain says otherwise.` },
    // `--help` shows a description up to its first full stop, so the default is said before the ported rule.
    intelligence: { ...fieldOf(SHAPE, "intelligence"), description: `How hard the work is, which chooses the crewmate's model, ${DEFAULT_LEVEL} unless given: ${ruleOf("intelligence", SHAPE_GROUP_DESCRIPTION)}` },
    premium_ask: { ...fieldOf(SHAPE, "premium_ask"), description: `${ruleOf("premium_ask", SHAPE_GROUP_DESCRIPTION)} With it the level is premium, whatever intelligence says.` },
    delivery: {
      type: "string",
      enum: DELIVERIES,
      description: "How finished work is delivered: local-only merges on the local main, direct-pr as a pull request on GitHub; the project's own setting, .crew/settings.json, unless given",
    },
    main: {
      type: "string",
      enum: MAIN_CHOICES,
      description: "The captain's answer, never your own, once a start for a pull request was refused because the local main is behind GitHub's: pull moves the local main forward first, as-is starts from it as it is",
    },
    project: { type: "string", description: "For a group's first mate, whose terminal is in no project: the project of this work, by its id. Any other agent's is this terminal's project" },
    ticket: { type: "string", description: "The Owner's ticket this work serves, as the project names it, such as QUIZ-T-12" },
    agent: { type: "string", description: "The id of the agent in Pomade's roster to start, and no other; unless given, one with room among those the captain chose for crewmates in Crew's settings. Its profile must have Full autonomy on" },
  },
};

export const START_CALL = { name: SPAWN.name, description, parameters } as const;
