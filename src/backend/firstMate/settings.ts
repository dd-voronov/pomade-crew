// What the Owner chooses for the First Mate: its model, in Crew's state in Pomade beside the crew's table, and in
// `Apps/pomade-crew/settings.json` whether it is on and whether it reads the workspace's instructions. The model and the
// instructions hold from its next run on, the switch at once.

import type { HostClient } from "pomade-kit/sdk";

import type { MateSettings, SetMateSettingsAnswer, SetMateSettingsRequest } from "../../firstMate/api.ts";
import { type ModelPick, WORKSPACE_MATE_MODEL_KEY, workspaceMatePickOf } from "../../tasks/models.ts";
import { FIRST_MATE_INSTRUCTIONS, FIRST_MATE_ON, firstMateIsOn, firstMateReadsInstructions } from "../engine/fileSwitch.ts";
import { APP_SETTINGS, writeAppSetting } from "../engine/sessions.ts";

export type MateChoices = {
  isOn: () => boolean;
  read: () => Promise<MateSettings>;
  set: (to: SetMateSettingsRequest) => Promise<SetMateSettingsAnswer>;
  readsInstructions: () => boolean;
  /** A run was made with this model. */
  ran: (pick: ModelPick) => void;
};

export type MateChoicesOptions = {
  workspace: string;
  /** Crew's state in Pomade; undefined while it is away. */
  state: () => Pick<HostClient["state"], "get" | "set"> | undefined;
  /** It was switched on or off. */
  turned: () => void;
  say: (words: string) => void;
};

export function mateChoices({ workspace, state, turned, say }: MateChoicesOptions): MateChoices {
  const readsInstructions = firstMateReadsInstructions({ workspace, say });
  let isOn = firstMateIsOn({ workspace, say });
  let ran: ModelPick | null = null;
  const kept = (): Pick<HostClient["state"], "get" | "set"> => {
    const there = state();
    if (!there) throw new Error("Crew is not connected to Pomade.");
    return there;
  };
  const read = async (): Promise<MateSettings> => ({ on: isOn, model: workspaceMatePickOf(await kept().get(WORKSPACE_MATE_MODEL_KEY)), ran, instructions: readsInstructions() });
  return {
    read,
    async set({ on, model, instructions }) {
      for (const [key, value] of [[FIRST_MATE_INSTRUCTIONS, instructions], [FIRST_MATE_ON, on]] as const) {
        const failed = value === undefined ? undefined : writeAppSetting(workspace, key, value);
        if (failed) return { status: "refused", reason: `${APP_SETTINGS} was left as it is: ${failed.problem}` };
      }
      if (on !== undefined && on !== isOn) {
        isOn = on;
        turned();
      }
      if (model !== undefined) await kept().set(WORKSPACE_MATE_MODEL_KEY, model);
      return { status: "ok", settings: await read() };
    },
    isOn: () => isOn,
    readsInstructions,
    ran: (pick) => void (ran = pick),
  };
}
