// What keeps a crewmate from its work until somebody sends it on: names and types only, so any side may read it.

/**
 * `pausing`: it was told to wait, and is still on the turn it was told in. `paused`: that turn is over. `stopped`: its
 * session was ended, by Crew's Stop or by hand. `broken`: its session ended by an error. `cut-off`: Pomade quit while
 * it was at work.
 */
export type HeldState = "pausing" | "paused" | "stopped" | "broken" | "cut-off";

export type Held = {
  state: HeldState;
  since: number;
  /** While `pausing`: why the crewmate has not been told yet, a sentence. */
  waits?: string;
  /** One of a team lead's crew, paused or stopped with its lead and sent on with it. */
  withLead?: true;
};

/** Held with nothing to ask of it and nobody to tell: whoever holds it knows. */
export const isQuiet = (state: HeldState | undefined): boolean => state === "pausing" || state === "paused" || state === "cut-off";
