import { fileURLToPath } from "node:url";
import { hostPrograms } from "@core/hostPrograms";
import { type Core, startCore } from "@core/index";
import { OwnCore } from "@core/ownCore";
import { onStage } from "@shared/cards";
import type { StartEngine } from "../../../src/engine/contract";
import { tellAtWork } from "./atWork";
import { firstStart } from "./firstStart";
import { crewHost } from "./host";
import { crewPolicy } from "./policy";
import { readyProcess } from "./process";

/** The folder the build put this file in, with the helpers' files and `resources/` beside it. */
const BUILT = fileURLToPath(new URL(".", import.meta.url));

/** Starts one group's core. Several run beside each other in one process (`ownCore.ts`). */
export const startEngine: StartEngine = async ({
  dataDir,
  claudeFolder,
  version,
  texts,
  say,
  directions,
  restartHold,
  landing,
  folders,
  atWork,
  quietLooks,
  programs,
}) => {
  readyProcess(claudeFolder);
  const own = new OwnCore();
  // A change of a file comes from outside the core, and is heard inside it.
  const heard = directions && {
    ...directions,
    onChange: (hear: () => void) => directions.onChange(() => own.run(hear)),
  };
  const core: Core = await own.run(async () => {
    hostPrograms.set(programs);
    firstStart(dataDir, claudeFolder);
    const host = crewHost({
      dataDir,
      version,
      built: BUILT,
      say,
      ...(heard ? { directions: heard } : {}),
      ...(restartHold ? { restartHold } : {}),
      ...(landing ? { landing } : {}),
      ...(folders ? { folders } : {}),
      ...(quietLooks ? { quietLooks } : {}),
    });
    return startCore(
      { ...host, agentTexts: texts },
      { policy: await crewPolicy(dataDir), startedByCommand: true },
    );
  });
  const { services, events, dispatch } = core;
  const noMoreWork = atWork && own.run(() => tellAtWork(core, atWork));
  return {
    facts: () =>
      own.run(() => ({
        models: services.availableModels().length,
        openTasks: services.tasks.list().filter(({ status }) => status !== "done" && status !== "dropped")
          .length,
        openCards: services.supervisor.cards.snapshot().filter(onStage).length,
      })),
    ask: (request, args) =>
      own.run(async () => dispatch(request as Parameters<typeof dispatch>[0], args as never)),
    onNews: (hear) => events.subscribe((channel, payload) => hear(channel, payload)),
    stop: () => {
      noMoreWork?.();
      return own.run(() => core.dispose());
    },
  };
};
