// The switches of the crew in its own sessions that stand in the workspace's `Apps/pomade-crew/settings.json`, on when
// it says nothing. Each is read whenever it is asked for, so a change needs no restart, by a page or by hand. The First Mate's two
// are off when the file says nothing. Whether it takes messages is read when the backend starts and turned in its own settings
// (`firstMate/settings.ts`), so a change by hand holds from the next start on.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import { type FileSwitch, GENERAL_INSTRUCTIONS, KEEP_AWAKE, type Turned } from "../../engine/fileSwitch.ts";
import { APP_SETTINGS, readAppSettings, writeAppSetting } from "./sessions.ts";

export type SwitchSetting = {
  /** What it can't make sense of is on, and is said once. */
  isOn: () => boolean;
  handlers: Record<string, (params: JsonValue) => Promise<JsonValue>>;
};

type SwitchSettingOptions = {
  workspace: string;
  /** Its key in the file. */
  key: string;
  methods: Pick<FileSwitch, "read" | "set">;
  /** What being on means, for the log. */
  meaning: string;
  /** It was turned on a page. */
  changed: () => void;
  say: (words: string) => void;
};

/** Reads one. `startsAs`: what it is when the file says nothing, or nothing it can make sense of. */
function reader({ workspace, key, meaning, say, startsAs }: Pick<SwitchSettingOptions, "workspace" | "key" | "meaning" | "say"> & { startsAs: boolean }): () => boolean {
  let said = "";
  return () => {
    const read = readAppSettings(workspace);
    const value = "raw" in read ? (read.raw[key] ?? startsAs) : undefined;
    const problem = typeof value === "boolean" ? "" : `${APP_SETTINGS}: ${"problem" in read ? read.problem : `"${key}" is ${JSON.stringify(value)}, not true or false`}; ${meaning}`;
    if (problem !== said && problem !== "") say(problem);
    said = problem;
    return typeof value === "boolean" ? value : startsAs;
  };
}

function switchSetting({ workspace, key, methods, meaning, changed, say }: SwitchSettingOptions): SwitchSetting {
  const isOn = reader({ workspace, key, meaning, say, startsAs: true });
  const answer = (): Promise<JsonValue> => Promise.resolve({ on: isOn() } satisfies Turned);
  return {
    isOn,
    handlers: {
      [methods.read]: answer,
      [methods.set]: (params) => {
        const on = typeof params === "object" && params !== null && !Array.isArray(params) ? params.on : undefined;
        if (typeof on !== "boolean") throw new HostError("invalid-params", "Give `on`, true or false.");
        const failed = writeAppSetting(workspace, key, on);
        if (failed) throw new HostError("io-error", `${APP_SETTINGS} was left as it is: ${failed.problem}`);
        changed();
        return answer();
      },
    },
  };
}

type Given = Pick<SwitchSettingOptions, "workspace" | "changed" | "say">;

/** Whether the crew reads the Owner's general instructions, those of the workspace. */
export const generalSetting = (given: Given): SwitchSetting => switchSetting({ ...given, key: "generalInstructions", methods: GENERAL_INSTRUCTIONS, meaning: "the crew reads the workspace's instructions" });

/** Whether the Mac is kept awake while the crew works. */
export const awakeSetting = (given: Given): SwitchSetting => switchSetting({ ...given, key: "keepAwake", methods: KEEP_AWAKE, meaning: "the Mac is kept awake while the crew works" });

/** Whether the workspace's First Mate takes messages. */
export const FIRST_MATE_ON = "firstMate";
export const firstMateIsOn = ({ workspace, say }: Pick<Given, "workspace" | "say">): boolean => reader({ workspace, say, key: FIRST_MATE_ON, meaning: "the First Mate takes no messages", startsAs: false })();

/** Whether the workspace's First Mate reads the workspace's instructions. Its own settings write it (`firstMate/settings.ts`). */
export const FIRST_MATE_INSTRUCTIONS = "firstMateInstructions";
export const firstMateReadsInstructions = ({ workspace, say }: Pick<Given, "workspace" | "say">): (() => boolean) => reader({ workspace, say, key: FIRST_MATE_INSTRUCTIONS, meaning: "the First Mate does not read the workspace's instructions", startsAs: false });
