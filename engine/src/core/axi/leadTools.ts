/**
 * The tools only a team lead has, by name. They reach its own crew
 * (`src/core/orchestrator/leadCrew.ts`) and stay tools where a crewmate's
 * others are commands of its shell.
 */
export const LEAD_TOOLS = {
  start: "start_crewmate",
  write: "write_to_crewmate",
  stop: "stop_crewmate",
  close: "close_crewmate",
  merge: "merge_crewmate",
  answerCard: "answer_card",
  raiseCard: "raise_card",
  crew: "my_crew",
  tellFirstmate: "tell_first_mate",
} as const;

export const LEAD_TOOL_NAMES: readonly string[] = Object.values(LEAD_TOOLS);
