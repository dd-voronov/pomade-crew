// The one answer to a call of a tool or a command verb that Crew has not built, whichever door it comes
// through: a command prints it as its refusal, the tool server gives it as the tool's answer.

/** The refusal's code, where the answer carries one. */
export const NOT_BUILT = "NOT_BUILT";

/** What the caller is told; `called` is what it called: a tool's name, or a command and its verb. */
export function notBuiltAnswer(called: string): string {
  return `Crew has not built ${called}. Nothing was done; do not call it again. Go on without it, and say what that leaves open.`;
}
