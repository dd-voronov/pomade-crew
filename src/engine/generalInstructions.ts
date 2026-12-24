// The switch in Crew's settings that says whether the crew in its own sessions reads the Owner's general instructions:
// what the page asks of the backend.

export const GENERAL_METHODS = {
  /** No parameters → `GeneralInstructions`. */
  read: "instructions.read",
  /** `{ on }` → `GeneralInstructions`. Refused, with the reason, while the settings file cannot be read. */
  set: "instructions.set",
} as const;

/** `{}`: the switch was turned on a page. */
export const INSTRUCTIONS_CHANGED = "instructions.changed";

export type GeneralInstructions = { on: boolean };
