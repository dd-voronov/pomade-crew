
const LEADING = /^\s*\/feedback(?=\s|$)/i;

/**
 * Whether a message is a feedback request: its first word is `/feedback`,
 * in any letter case, alone or followed by a space or a new line.
 */
export function isFeedbackRequest(text: string | null | undefined): boolean {
  return typeof text === "string" && LEADING.test(text);
}

