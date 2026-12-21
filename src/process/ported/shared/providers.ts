
/**
 * A crewmate session's web search: `tool` is the name its tool list gives
 * it; `loadsBy` names the tool that loads it when the list holds it by name
 * only, as Claude's client does with every tool off its kept list
 * (docs/claude-client.md).
 */
export type CrewSearch = { tool: string; loadsBy?: "ToolSearch" };

