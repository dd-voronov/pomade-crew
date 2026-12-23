import { join } from "node:path";
import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import { nameHostResources } from "@core/session/hostResources";

/** What is set once for the process, whatever number of cores runs in it. */
export function readyProcess(
  claudeFolder: string,
  instructions?: (cwd: string) => string | undefined,
): void {
  nameHostClaudeFolder(claudeFolder);
  if (instructions)
    nameHostResources({
      instructions: (cwd) => {
        const content = instructions(cwd);
        return content === undefined ? undefined : { path: cwd, content };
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
