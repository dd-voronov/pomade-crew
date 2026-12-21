
/**
 * The most a rule's notes may hold, in characters (docs/automation.md, "A
 * rule's notes"): about 1,200 words, the captain's choice. A longer page is
 * refused, never cut.
 */
export const RULE_NOTES_MAX_CHARS = 8000;

/** One event an integration told, as a run carries it: its id there and its typed summary. */
export type AutomationEventItem = {
  id: string;
  summary: string;
  /**
   * The event screen kept it from the first mate, as plainly not what the
   * rule waits for (docs/automation.md, "The event screen"). It stays on the
   * run so it is never looked at again, and the history can show it.
   */
  screened?: true;
};
