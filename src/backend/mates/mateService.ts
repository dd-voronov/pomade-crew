// What the backend answers about the groups' first mates, a method each of the manifest's `api` (`src/mates/api.ts`).
// They are the Owner's way to a first mate, so they answer Crew's own screen alone, and no command has a verb for them.

import type { ApiHandler } from "pomade-kit/sdk";

import { MATE_METHODS } from "../../mates/api.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { asJson, neededText, paramsOf } from "../params.ts";
import type { Mates } from "./mates.ts";

export function mateService(mates: Pick<Mates, "read" | "send">): Record<string, ApiHandler> {
  return closedToOthers(
    {
      [MATE_METHODS.read]: async (raw) => asJson(await mates.read(neededText(paramsOf(raw), "groupId"))),
      [MATE_METHODS.send]: async (raw) => {
        const params = paramsOf(raw);
        return asJson(await mates.send(neededText(params, "groupId"), neededText(params, "text")));
      },
    },
    [],
  );
}
