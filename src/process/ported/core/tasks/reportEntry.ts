
/**
 * How many characters of a report's needs_firstmate, waiting_on_captain
 * reason and check_back waiting_for reach the first mate and the task's
 * wait. A longer one is delivered cut, with its counts and where to read
 * the rest, and its report's entry keeps it whole (`ReportEntry.whole`).
 */
export const DELIVERED_ASK_LIMIT = 4000;

/** A report's asks kept whole on its entry because their delivered copies were cut. */
export type WholeAsks = { needsFirstmate?: string; waitReason?: string; waitingFor?: string };
