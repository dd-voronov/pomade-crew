// A switch of Crew's settings for the crew in its own sessions that is kept in the workspace's
// `Apps/pomade-crew/settings.json`: what the page asks of the backend for each.

export type FileSwitch = {
  /** No parameters → `Turned`. */
  read: string;
  /** `{ on }` → `Turned`. Refused, with the reason, while the settings file cannot be read. */
  set: string;
  /** Crew's event, `{}`: the switch was turned on a page. */
  changed: string;
};
export type Turned = { on: boolean };

/** Whether the crew reads the Owner's general instructions. */
export const GENERAL_INSTRUCTIONS: FileSwitch = { read: "instructions.read", set: "instructions.set", changed: "instructions.changed" };
/** Whether the Mac is kept awake while the crew works. */
export const KEEP_AWAKE: FileSwitch = { read: "awake.read", set: "awake.set", changed: "awake.changed" };
