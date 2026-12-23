import { join } from "node:path";
import type { HostCapabilities } from "@core/host";
import type { HostDirections } from "@core/knowledge/hostDirections";
import { forkChildProcess } from "@core/sql/forkChildProcess";
import { crewKeychain } from "./keychain";
import { asNode } from "./process";

/**
 * Crew's side of the seam. What is absent here is off in the core: windows,
 * updates, voice, screen pictures, secrets, crewmates'
 * browsers and side panels; the Mac is kept awake by Crew itself (`atWork.ts`).
 */
export function crewHost({
  dataDir,
  copiesDir,
  version,
  built,
  landing,
  clearing,
  pushes,
  say,
  directions,
  restartHold,
  folders,
  projects,
  account,
  routing,
  quietLooks,
  leftOut,
  runbooks,
}: {
  dataDir: string;
  copiesDir?: string | undefined;
  version: string;
  built: string;
  landing?: HostCapabilities["landing"];
  clearing?: HostCapabilities["clearing"];
  pushes?: HostCapabilities["pushes"];
  say: (words: string) => void;
  directions?: HostDirections;
  restartHold?: HostCapabilities["restartHold"];
  folders?: HostCapabilities["folders"] | undefined;
  projects?: HostCapabilities["projects"] | undefined;
  account?: HostCapabilities["account"];
  routing?: HostCapabilities["routing"];
  quietLooks?: HostCapabilities["quietLooks"];
  leftOut?: HostCapabilities["leftOut"];
  runbooks?: HostCapabilities["runbooks"];
}): HostCapabilities {
  const helper = (name: string) => forkChildProcess(join(built, `${name}.mjs`), asNode);
  return {
    app: {
      version,
      platform: process.platform,
      // Reads no stand-in a shell may have left in the environment, and finds its files in `resourcesDir`.
      packaged: true,
      userDataDir: dataDir,
      ...(copiesDir ? { workingCopiesDir: copiesDir } : {}),
      appDir: built,
      resourcesDir: join(built, "resources"),
    },
    asksNobody: true,
    ...(directions ? { directions } : {}),
    ...(restartHold ? { restartHold } : {}),
    ...(landing ? { landing } : {}),
    ...(clearing ? { clearing } : {}),
    ...(pushes ? { pushes } : {}),
    ...(folders ? { folders } : {}),
    ...(projects ? { projects } : {}),
    ...(account ? { account } : {}),
    ...(routing ? { routing } : {}),
    ...(quietLooks ? { quietLooks } : {}),
    ...(leftOut ? { leftOut } : {}),
    ...(runbooks ? { runbooks } : {}),
    openExternal: async (url) => say(`the engine wants to open ${new URL(url).origin}`),
    notifications: { supported: () => false, focused: () => true, show: () => {} },
    presence: {
      getStartAtLogin: () => false,
      setStartAtLogin: () => {},
      setShowInDock: () => {},
    },
    keychain: crewKeychain(),
    sqlProcess: helper("sqlProcess"),
    recordProcess: helper("recordProcess"),
    axiProcess: helper("axiProcess"),
    programProcess: helper("programProcess"),
    setAsideProcess: helper("setAsideProcess"),
  };
}
