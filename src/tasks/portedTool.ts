// Reading the ported tool data for a call of Crew's own command: a tool by its name, one of its fields, and a
// text without a passage on something Crew does not have.

import type { JsonSchema } from "../cards/callShape.ts";
import type { ToolData, ToolEntry } from "../process/tools/types.ts";

export function toolNamed(name: string, tools: readonly ToolEntry[]): ToolData {
  const found = tools.map((entry) => (typeof entry === "function" ? entry("commands") : entry)).find((tool) => tool.name === name);
  if (!found) throw new Error(`no ported tool is named ${name}`);
  return found;
}

export function fieldOf(tool: ToolData, name: string): JsonSchema {
  const field = (tool.parameters as JsonSchema).properties?.[name];
  if (!field) throw new Error(`the ported ${tool.name} has no field ${name}`);
  return field;
}

/** `text` without the passage from `from` up to `to`, or to the end. */
export function without(text: string, from: string, to?: string): string {
  const start = text.indexOf(from);
  const end = to === undefined ? text.length : text.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`the ported text has no passage from "${from}"`);
  return `${text.slice(0, start)}${text.slice(end)}`;
}

/** A tool's name, description and parameters, as a command or a tool server serves it. */
export type ToolCall = { readonly name: string; readonly description: string; readonly parameters: JsonSchema };

/** The tool's call with these of its fields; one Crew does nothing with is left out, so nobody relies on it. */
export function callOf(tool: ToolData, names: readonly string[], description: string, changed: Record<string, JsonSchema> = {}): ToolCall {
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
