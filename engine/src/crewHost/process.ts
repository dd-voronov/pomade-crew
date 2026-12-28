import { join } from "node:path";
import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import { givenText } from "@core/session/given";
import { nameHostResources } from "@core/session/hostResources";
import type { EngineStart } from "../../../src/engine/contract";

/** What is set once for the process, whatever number of cores runs in it. */
export function readyProcess(
  claudeFolder: string,
  instructions?: EngineStart["instructions"],
): void {
  nameHostClaudeFolder(claudeFolder);
  if (instructions)
    nameHostResources({
      instructions: (cwd) => {
        const content = instructions(cwd, "crewmate");
        if (content === undefined) return undefined;
        return typeof content === "string"
          ? { path: cwd, content }
          : { path: cwd, content: givenText(content), pieces: content };
      },
      skillRoots: [join(claudeFolder, "skills")],
    });
  // Pi asks pi.dev for its catalog of models unless told that there is no connection.
  process.env.PI_OFFLINE = "1";
  // Pomade runs this process as Node by this variable. An agent's shell must not have it: an Electron app started
  // there would come up as Node. The core's own helpers get it back (`asNode`).
  delete process.env.ELECTRON_RUN_AS_NODE;
}

/** The environment that makes this process's program run a script, Electron or Node. */
export const asNode = (): NodeJS.ProcessEnv => ({ ...process.env, ELECTRON_RUN_AS_NODE: "1" });
