// Crew's stand-in for upstream `src/core/axi/appToolAnswers.ts`, which shapes some tools' answers for a
// shell. No tool Crew serves as a command has a shape of its own: its text is the result.

export function shapeAppToolAnswer(
  _commandName: string,
  _verb: string,
  _toolName: string,
  _params: Record<string, unknown>,
  rawText: string,
): { data: Record<string, unknown>; help: string[] } {
  return { data: { result: rawText || "ok" }, help: [] };
}
