type OwnerHold = { crashed: boolean; as?: "paused" | "stopped" | undefined };

/** What the first mate reads beside a task only the captain can set going. This file imports nothing: the tools stand on it. i18n-exempt: served to the agent */
export function ownerHoldLine({ crashed, as }: OwnerHold): string {
  if (crashed)
    return "stopped, because the app ended unexpectedly twice in a row during its turn, and only the captain can set it going again";
  return `${as ? `${as} by the captain` : "stopped since the app was closed"}, until the captain continues it or writes to its crewmate`;
}

export const ownerHoldWords = (taskId: string, hold: OwnerHold): string =>
  `Task ${taskId} is ${ownerHoldLine(hold)}.`;
