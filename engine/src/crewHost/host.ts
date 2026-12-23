import { join } from "node:path";
import { absentKeychain, type HostCapabilities } from "@core/host";
import type { HostDirections } from "@core/knowledge/hostDirections";
import { forkChildProcess } from "@core/sql/forkChildProcess";
import { asNode } from "./process";

/**
 * Crew's side of the seam. What is absent here is off in the core: windows,
 * the Keychain, updates, voice, screen pictures, secrets, crewmates'
 * browsers and side panels; the Mac is kept awake by Crew itself (`atWork.ts`).
 */
export function crewHost({
  dataDir,
  version,
  built,
  landing,
  say,
  directions,
  restartHold,
  folders,
  quietLooks,
}: {
  dataDir: string;
  version: string;
  built: string;
  landing?: HostCapabilities["landing"];
  say: (words: string) => void;
  directions?: HostDirections;
  restartHold?: HostCapabilities["restartHold"];
  folders?: HostCapabilities["folders"] | undefined;
  quietLooks?: HostCapabilities["quietLooks"];
}): HostCapabilities {
  const helper = (name: string) => forkChildProcess(join(built, `${name}.mjs`), asNode);
  return {
    app: {
      version,
      platform: process.platform,
      // Reads no stand-in a shell may have left in the environment, and finds its files in `resourcesDir`.
      packaged: true,
      userDataDir: dataDir,
      appDir: built,
      resourcesDir: join(built, "resources"),
    },
    asksNobody: true,
    ...(directions ? { directions } : {}),
    ...(restartHold ? { restartHold } : {}),
    ...(landing ? { landing } : {}),
    ...(folders ? { folders } : {}),
    ...(quietLooks ? { quietLooks } : {}),
    openExternal: async (url) => say(`the engine wants to open ${new URL(url).origin}`),
    notifications: { supported: () => false, focused: () => true, show: () => {} },
    presence: {
      getStartAtLogin: () => false,
      setStartAtLogin: () => {},
      setShowInDock: () => {},
    },
    keychain: absentKeychain,
    sqlProcess: helper("sqlProcess"),
    recordProcess: helper("recordProcess"),
    axiProcess: helper("axiProcess"),
    programProcess: helper("programProcess"),
    setAsideProcess: helper("setAsideProcess"),
  };
}
