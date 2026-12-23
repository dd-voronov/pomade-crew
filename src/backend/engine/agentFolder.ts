// `Agents/Crew-agent`, the crew's own agent: its login, its instructions and its skills. The Agents app is told that the
// folder is Crew's before Crew writes instructions there, so it does not take the folder for an agent of the Owner's.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { type JsonValue, PROVIDER_REPORT_AGENT_METHOD, SESSIONS_APP_ID } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { CREW_AGENT } from "../provider/facts.ts";

export const AGENT_FOLDER_NAME = "Crew-agent";
export const AGENT_FOLDER = `Agents/${AGENT_FOLDER_NAME}`;

/** What the crew reads before the Owner wrote anything of their own. */
export const FIRST_INSTRUCTIONS = `# Instructions for the crew

Every first mate and every crewmate of the Crew app reads this file before its work, in every project, together with
the \`CLAUDE.md\` of the workspace. A crewmate also reads that of its project. Write here what holds for the crew alone.
`;

export type AgentFolderOptions = {
  workspace: string;
  /** Pomade; undefined while it is away. */
  host: () => { apps: Pick<HostClient["apps"], "call"> } | undefined;
  say: (words: string) => void;
};

/**
 * Reports the folder, and once the Agents app took it writes the first `CLAUDE.md` there, unless there is one. To be
 * called at each connection to Pomade and each time the Agents app says it is ready: that app forgets a report.
 */
export function agentFolder({ workspace, host, say }: AgentFolderOptions): { claim: () => Promise<void> } {
  let lastSaid = "";
  const sayOnce = (words: string): void => {
    if (words !== lastSaid) say(words);
    lastSaid = words;
  };
  return {
    async claim() {
      const pomade = host();
      if (!pomade) return;
      try {
        await pomade.apps.call(SESSIONS_APP_ID, PROVIDER_REPORT_AGENT_METHOD, { ...CREW_AGENT, folder: AGENT_FOLDER_NAME } as unknown as JsonValue);
      } catch (error) {
        const refused = error instanceof HostError && error.code === "invalid-params";
        const words = error instanceof Error ? error.message : String(error);
        return sayOnce(refused ? `the Agents app refused ${AGENT_FOLDER} as Crew's, so no CLAUDE.md is written there: ${words}` : `the Agents app was not told yet that ${AGENT_FOLDER} is Crew's: ${words}`);
      }
      try {
        const folder = join(workspace, AGENT_FOLDER);
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "CLAUDE.md"), FIRST_INSTRUCTIONS, { flag: "wx" });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") sayOnce(`the first CLAUDE.md of ${AGENT_FOLDER} was not written: ${String(error)}`);
      }
    },
  };
}
