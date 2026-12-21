// The `emit_card` call as an agent in a terminal makes it, with `pomade-crew-card emit`: the kit's
// parameters without the ones whose promise Crew cannot keep yet, and the words that name the command.

import { crewmateCardParamsFor, EMIT_CARD_TOOL_NAME } from "pomade-kit/cards";

import { crewmateEmitCardDescription } from "../process/ported/core/prompts/cardContract.ts";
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

/** The kit's words name the command `crew-card-axi`; the one an agent can run is `pomade-crew-card`. */
export function namingTheCommand(text: string): string {
  return text.replaceAll("crew-card-axi emit", `${CARD_COMMAND} emit`);
}

function offered(): JsonSchema {
  const all = JSON.parse(namingTheCommand(JSON.stringify(crewmateCardParamsFor("commands")))) as JsonSchema;
  return { ...all, properties: Object.fromEntries(Object.entries(all.properties ?? {}).filter(([name]) => !NOT_OFFERED.has(name))) };
}

export const CARD_CALL = {
  name: EMIT_CARD_TOOL_NAME,
  description: namingTheCommand(crewmateEmitCardDescription("commands")),
  parameters: offered(),
} as const;
