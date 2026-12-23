/** What the first mate is told of a task only the captain can set going. It imports nothing: the tools stand on it. i18n-exempt: served to the agent */
export function ownerHoldWords(taskId: string, crashed: boolean): string {
  return crashed
    ? `Task ${taskId} is stopped, because the app ended unexpectedly twice in a row during its turn, and only the captain can set it going again.`
    : `Task ${taskId} is stopped since the app was closed, until the captain continues it or writes to its crewmate.`;
}
