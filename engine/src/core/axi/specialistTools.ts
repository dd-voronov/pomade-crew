/** The tools that start a specialist, and those only a specialist has, by name. */
export const SPECIALIST_TOOLS = {
  start: "start_specialist",
  result: "show_result",
  outside: "run_outside",
} as const;

/** The only choices on a specialist's result: the captain takes it, or wants it done otherwise. */
export const ACCEPT_RESULT = "accept";
export const REWORK_RESULT = "rework";

/** The result card of a specialist's task. Shown again it is revised, and once the captain chose on it, a new one follows. */
export const RESULT_CARD = "result";
/** Whether a card's own id on its task is that of a result card. */
export const isResultCard = (id: string): boolean => /^result(?:-\d+)?$/.test(id);
