import { join } from "node:path";
import type { HostCapabilities } from "@core/host";
import type { HostDirections } from "@core/knowledge/hostDirections";
import { forkChildProcess } from "@core/sql/forkChildProcess";
import { crewKeychain } from "./keychain";
import { macMemory } from "./memory";
import { asNode } from "./process";

/**
 * Crew's side of the seam. What is absent here is off in the core: windows,
 * updates, voice, screen pictures, secrets and side panels; the Mac is kept
 * awake by Crew itself (`atWork.ts`), and crewmates' pages are Pomade's.
 */
export function crewHost({
  dataDir,
  copiesDir,
  version,
  built,
  landing,
  browserPages,
  clearing,
  pushes,
  say,
  directions,
  mergeRules,
  cardChoices,
  outsideWaits,
  passedRequests,
  crewPlaces,
  limits,
  restartHold,
  folders,
  projects,
  account,
  routing,
  quietLooks,
  leftOut,
  runbooks,
  programRules,
}: {
  dataDir: string;
  copiesDir?: string | undefined;
  version: string;
  built: string;
  landing?: HostCapabilities["landing"];
  browserPages?: HostCapabilities["browserPages"];
  clearing?: HostCapabilities["clearing"];
  pushes?: HostCapabilities["pushes"];
  say: (words: string) => void;
  directions?: HostDirections;
  mergeRules?: HostCapabilities["mergeRules"];
  cardChoices?: HostCapabilities["cardChoices"];
  outsideWaits?: HostCapabilities["outsideWaits"];
  passedRequests?: HostCapabilities["passedRequests"];
  crewPlaces?: HostCapabilities["crewPlaces"];
  limits?: HostCapabilities["limits"];
  restartHold?: HostCapabilities["restartHold"];
  folders?: HostCapabilities["folders"] | undefined;
  projects?: HostCapabilities["projects"] | undefined;
  account?: HostCapabilities["account"];
  routing?: HostCapabilities["routing"];
  quietLooks?: HostCapabilities["quietLooks"];
  leftOut?: HostCapabilities["leftOut"];
  runbooks?: HostCapabilities["runbooks"];
  programRules?: HostCapabilities["programRules"];
}): HostCapabilities {
  const helper = (name: string) => forkChildProcess(join(built, `${name}.mjs`), asNode);
  return {
    app: {
      version,
      platform: process.platform,
      // Reads no stand-in a shell may have left in the environment, and finds its files in `resourcesDir`.
      packaged: true,
      // All that is said of this computer goes to Claude, so its own name stays here.
      computerName: "This Mac",
      userDataDir: dataDir,
      ...(copiesDir ? { workingCopiesDir: copiesDir } : {}),
      appDir: built,
      resourcesDir: join(built, "resources"),
    },
    asksNobody: true,
    // One card for the whole workspace, on the First Mate's screen, in place of one from each group's core.
    tellsOfUpdates: true,
    servesCutAgain: true,
    goesByLastModels: true,
    ...(directions ? { directions } : {}),
    ...(mergeRules ? { mergeRules } : {}),
    ...(cardChoices ? { cardChoices } : {}),
    ...(outsideWaits ? { outsideWaits } : {}),
    ...(passedRequests ? { passedRequests } : {}),
    ...(crewPlaces ? { crewPlaces } : {}),
    ...(limits ? { limits } : {}),
    ...(restartHold ? { restartHold } : {}),
    ...(landing ? { landing } : {}),
    ...(browserPages ? { browserPages } : {}),
    ...(clearing ? { clearing } : {}),
    ...(pushes ? { pushes } : {}),
    ...(folders ? { folders } : {}),
    ...(projects ? { projects } : {}),
    ...(account ? { account } : {}),
    ...(routing ? { routing } : {}),
    ...(quietLooks ? { quietLooks } : {}),
    ...(leftOut ? { leftOut } : {}),
    ...(runbooks ? { runbooks } : {}),
    ...(programRules ? { programRules } : {}),
    openExternal: async (url) => say(`the engine wants to open ${new URL(url).origin}`),
    notifications: { supported: () => false, focused: () => true, show: () => {} },
    presence: {
      getStartAtLogin: () => false,
      setStartAtLogin: () => {},
      setShowInDock: () => {},
    },
    ...(process.platform === "darwin" ? { resourceMemory: () => macMemory() } : {}),
    keychain: crewKeychain(),
    sqlProcess: helper("sqlProcess"),
    recordProcess: helper("recordProcess"),
    axiProcess: helper("axiProcess"),
    programProcess: helper("programProcess"),
    setAsideProcess: helper("setAsideProcess"),
  };
}
