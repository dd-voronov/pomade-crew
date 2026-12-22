// What the backend answers about the groups' first mates, a method each of the manifest's `api` (`src/mates/api.ts`).
// They are the Owner's way to a first mate, so they answer Crew's own screen alone, and no command has a verb for them;
// but for `mates.fold`, which the hooks of a first mate's own agent ask.

import type { AgentTabInfo } from "pomade-kit/protocol";
import type { ApiHandler } from "pomade-kit/sdk";

import { MATE_METHODS } from "../../mates/api.ts";
import { isFoldMoment } from "../../mates/foldTexts.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { asJson, callerOf, invalid, neededText, paramsOf, textOf } from "../params.ts";
import type { Mates } from "./mates.ts";

export function mateService(mates: Pick<Mates, "read" | "send" | "startFresh" | "past" | "fold">, tabsNow: () => Promise<readonly AgentTabInfo[]>): Record<string, ApiHandler> {
  return closedToOthers(
    {
      [MATE_METHODS.read]: async (raw) => asJson(await mates.read(neededText(paramsOf(raw), "groupId"))),
      [MATE_METHODS.send]: async (raw) => {
        const params = paramsOf(raw);
        return asJson(await mates.send(neededText(params, "groupId"), neededText(params, "text")));
      },
      [MATE_METHODS.fresh]: async (raw) => asJson(await mates.startFresh(neededText(paramsOf(raw), "groupId"))),
      [MATE_METHODS.past]: (raw) => asJson({ conversations: mates.past(neededText(paramsOf(raw), "groupId")) }),
      [MATE_METHODS.fold]: async (raw) => {
        const params = paramsOf(raw);
        const { moment } = params;
        const caller = callerOf(params) ?? invalid("caller is missing.");
        if (!isFoldMoment(moment)) return invalid("moment is before, after or done.");
        return asJson({ text: await mates.fold(caller, await tabsNow(), moment, textOf(params, "summary")) });
      },
    },
    [],
  );
}
