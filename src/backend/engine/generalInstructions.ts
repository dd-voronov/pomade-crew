// Whether the crew reads the Owner's general instructions, those of the workspace: `generalInstructions` in the
// workspace's `Apps/pomade-crew/settings.json`, on when it says nothing. Read each time an agent is given instructions,
// so a change needs no restart.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import { GENERAL_METHODS, type GeneralInstructions } from "../../engine/generalInstructions.ts";
import { APP_SETTINGS, readAppSettings, writeAppSetting } from "./sessions.ts";

const KEY = "generalInstructions";

export type GeneralSetting = {
  /** What it can't make sense of is on, and is said once. */
  isOn: () => boolean;
  handlers: Record<string, (params: JsonValue) => Promise<JsonValue>>;
};

export type GeneralSettingOptions = {
  workspace: string;
  /** It was turned on a page. */
  changed: () => void;
  say: (words: string) => void;
};

export function generalSetting({ workspace, changed, say }: GeneralSettingOptions): GeneralSetting {
  let said = "";
  const isOn = (): boolean => {
    const read = readAppSettings(workspace);
    const value = "raw" in read ? (read.raw[KEY] ?? true) : undefined;
    const problem = typeof value === "boolean" ? "" : `${APP_SETTINGS}: ${"problem" in read ? read.problem : `"${KEY}" is ${JSON.stringify(value)}, not true or false`}; the crew reads the workspace's instructions`;
    if (problem !== said && problem !== "") say(problem);
    said = problem;
    return typeof value === "boolean" ? value : true;
  };
  const answer = (): Promise<JsonValue> => Promise.resolve({ on: isOn() } satisfies GeneralInstructions);
  return {
    isOn,
    handlers: {
      [GENERAL_METHODS.read]: answer,
      [GENERAL_METHODS.set]: (params) => {
        const on = typeof params === "object" && params !== null && !Array.isArray(params) ? params.on : undefined;
        if (typeof on !== "boolean") throw new HostError("invalid-params", "Give `on`, true or false.");
        const failed = writeAppSetting(workspace, KEY, on);
        if (failed) throw new HostError("io-error", `${APP_SETTINGS} was left as it is: ${failed.problem}`);
        changed();
        return answer();
      },
    },
  };
}
