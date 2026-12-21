
/**
 * How the first mate closes a task assigned to it (docs/task-graph.md, "A
 * task assigned to the first mate"), said once for every place that serves
 * it: the hand-off wake and answer, the context row, DoneClose's refusal and
 * the settled wake's after-merge words.
 */
// i18n-exempt: served to the first mate's model, never shown to a person
export const FIRSTMATE_TASK_CLOSE_WORDS =
  "Do it with your own tools, then close it with settle_task done, why finished, with evidence of what you changed and what shows it, and a closing sentence naming it; drop it with update_task drop and a reason when other work covers it.";

