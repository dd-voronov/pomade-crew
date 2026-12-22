// The calls of `pomade-crew-card`: `emit_card`, `close_card`, `reply` and `revise_required_action`, each one
// declaration of its name, description and parameters, which a command and a tool server serve alike. The words
// are Infinitary's, those of `emit_card`'s parameters through pomade-kit, and name Crew's commands. A field whose
// promise Crew cannot keep is left out.

import { crewmateCardParamsFor, EMIT_CARD_TOOL_NAME } from "pomade-kit/cards";

import { crewCardActionsDescription, crewmateEmitCardDescription } from "../process/ported/core/prompts/cardContract.ts";
import { APP_ID } from "../app.ts";
import { PORTED_TOOLS as CARD_TOOLS } from "../process/ported/core/pi/cardTool.ts";
import { PORTED_TOOLS as CREWMATE_TOOLS } from "../process/ported/core/pi/crewmateTaskTools.ts";
import { callOf, type ToolCall, toolNamed, without } from "../tasks/portedTool.ts";
import type { JsonSchema } from "./callShape.ts";

export const CARD_COMMAND = "pomade-crew-card";

/**
 * Parameters left out of the command, each because Crew would take it and do nothing with it: kept
 * copies of files, live app data for a card's script, a change's saved story, and what a click grants
 * or files for a task.
 */
const NOT_OFFERED: ReadonlySet<string> = new Set([
  "files",
  "reads",
  "sql",
  "presentation",
  "since_seen",
  "parts",
  "validation_request",
  "allows",
  "standing",
  "contribution_reason",
  "operation_id",
]);

/** Crew's own field: Infinitary takes the message of the commit with the story of a change (`prepare_change`), which Crew does not have. */
const SQUASH: JsonSchema = {
  type: "object",
  description:
    "On a crewmate's merge card: the message of the one commit your branch becomes on main, footers included. Leave it out, and the message is your one commit's, or this card's title over the subjects of your commits.",
  additionalProperties: false,
  required: ["subject"],
  properties: { subject: { type: "string" }, body: { type: "string" } },
};

/** The kit's own words, with its names for Infinitary's commands (`crew-card-axi`) as Crew's (`pomade-crew-card`). */
export function kitWords(text: string): string {
  return text.replace(/\bcrew-([a-z]+)-axi\b/g, `${APP_ID}-$1`);
}

function offered(): JsonSchema {
  const all = JSON.parse(kitWords(JSON.stringify(crewmateCardParamsFor("commands")))) as JsonSchema;
  const properties = Object.fromEntries(Object.entries(all.properties ?? {}).filter(([name]) => !NOT_OFFERED.has(name)));
  // The kit's words on actions name a write Infinitary keeps for the captain, which Crew has none of.
  return { ...all, properties: { ...properties, actions: { ...properties.actions, description: crewCardActionsDescription("commands") }, squash: SQUASH } };
}

export const CARD_CALL: ToolCall = {
  name: EMIT_CARD_TOOL_NAME,
  description: crewmateEmitCardDescription("commands"),
  parameters: offered(),
};

const CLOSE = toolNamed("close_card", CARD_TOOLS);
export const CLOSE_CALL = callOf(CLOSE, ["card_id", "reason"], CLOSE.description);

const REPLY = toolNamed("reply", CREWMATE_TOOLS);
export const REPLY_CALL = callOf(
  REPLY,
  ["card_id", "text", "interim", "answers_message"],
  // Infinitary lets an agent write under any card; in Crew a card is its author's alone.
  `Write in the thread of a card of your own: plain prose, a few sentences. ${without(REPLY.description, "Write in any card's thread", "Only a line whose")}`,
);

const REVISE = toolNamed("revise_required_action", CREWMATE_TOOLS);
export const REVISE_ACTION_CALL = callOf(REVISE, Object.keys((REVISE.parameters as JsonSchema).properties ?? {}), REVISE.description);

/** Every call of the command, by its verb. */
export const CARD_CALLS = { emit: CARD_CALL, close: CLOSE_CALL, reply: REPLY_CALL, "revise-action": REVISE_ACTION_CALL } as const;
