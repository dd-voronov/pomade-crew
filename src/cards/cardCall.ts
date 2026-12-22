// The `emit_card` call as an agent in a terminal makes it, with `pomade-crew-card emit`: the kit's
// parameters without the ones whose promise Crew cannot keep yet, in words that name Crew's commands.

import { crewmateCardParamsFor, EMIT_CARD_TOOL_NAME } from "pomade-kit/cards";

import { crewCardActionsDescription, crewmateEmitCardDescription } from "../process/ported/core/prompts/cardContract.ts";
import { APP_ID } from "../app.ts";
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

/** The kit's own words, with its names for Infinitary's commands (`crew-card-axi`) as Crew's (`pomade-crew-card`). */
export function kitWords(text: string): string {
  return text.replace(/\bcrew-([a-z]+)-axi\b/g, `${APP_ID}-$1`);
}

function offered(): JsonSchema {
  const all = JSON.parse(kitWords(JSON.stringify(crewmateCardParamsFor("commands")))) as JsonSchema;
  const properties = Object.fromEntries(Object.entries(all.properties ?? {}).filter(([name]) => !NOT_OFFERED.has(name)));
  // The kit's words on actions name a write Infinitary keeps for the captain, which Crew has none of.
  return { ...all, properties: { ...properties, actions: { ...properties.actions, description: crewCardActionsDescription("commands") } } };
}

export const CARD_CALL = {
  name: EMIT_CARD_TOOL_NAME,
  description: crewmateEmitCardDescription("commands"),
  parameters: offered(),
} as const;
