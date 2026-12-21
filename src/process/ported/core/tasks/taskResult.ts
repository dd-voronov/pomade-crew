
/** What opens a typed result on a report wake and in a brief that builds on it. */
export const RESULT_WORDS = "Its result, as declared:";

/** The result as the brief and the wake show it: compact JSON. */
export function resultText(result: unknown): string {
  return JSON.stringify(result);
}

