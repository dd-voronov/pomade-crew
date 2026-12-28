// The crew's own agent as all engines share it: what its sessions read, the models they run on, and the one account.

import { join } from "node:path";

import type { HostClient } from "pomade-kit/sdk";

import { ACCOUNT_CHANGED } from "../../engine/api.ts";
import type { EngineStart, EngineTexts, OpenLogin } from "../../engine/contract.ts";
import { ROSTER_EVENTS } from "../../tasks/projectRoster.ts";
import { AGENTS_READY } from "../provider/ready.ts";
import { type CrewAccount, crewAccount } from "./account.ts";
import { AGENT_FOLDER, agentFolder } from "./agentFolder.ts";
import { briefDocuments } from "./briefDocuments.ts";
import { crewInstructions } from "./instructions.ts";
import { crewModels } from "./models.ts";
import { type Specialists, specialists } from "./specialists.ts";

/** Beside the engines' folders, none of which has a name with a dot in front. */
const LOGIN_FOLDER = "Apps/pomade-crew/engine/.login";

const FOR_GROUP_LEADER = "The instructions of the captain for you: those of Crew's own agent and those of the workspace. Every crewmate has them too, and those of its project besides, so name none of these files among a task's documents. They replace every earlier copy, also one a summary quotes.";
const FOR_GROUP_LEADER_ALONE = "The instructions of the captain for you: those of Crew's own agent alone. Every crewmate has them too, and those of its project besides, so name none of these files among a task's documents. They replace every earlier copy, also one a summary quotes. Instructions of the workspace that you were given before hold no more.";

export type CrewAgentOptions = {
  workspace: string;
  openLogin: () => Promise<OpenLogin>;
  host: () => HostClient | undefined;
  /** Tells every engine that runs that another login is in the folder. */
  loginReplaced: () => void;
  /** How many crewmates are in mid-turn. */
  crewmates?: () => number;
  /** The account is another one than it was, or its limits are. */
  accountChanged?: () => void;
  /** Whether the crew reads the workspace's instructions; absent, it does. */
  general?: () => boolean;
  say: (words: string) => void;
};

export type CrewAgent = {
  /** What each engine is started with. */
  start: Required<Pick<EngineStart, "instructions" | "models" | "documents">>;
  /** The Owner's specialists. */
  specialists: Specialists;
  account: Pick<CrewAccount, "heard" | "standing" | "state" | "tryAgain">;
  handlers: CrewAccount["handlers"];
  /** A group's texts with the instructions the Group Leader reads. */
  withInstructions: (texts: EngineTexts) => EngineTexts;
  /** Pomade is there. */
  connected: (host: HostClient) => Promise<void>;
  stop: () => void;
};

export function crewAgent({ workspace, openLogin, host, loginReplaced, crewmates, accountChanged, general = () => true, say }: CrewAgentOptions): CrewAgent {
  const folder = join(workspace, AGENT_FOLDER);
  const instructions = crewInstructions({ workspace, agentFolder: folder, general, say });
  const account = crewAccount({
    open: async () => (await openLogin())({ claudeFolder: folder, dataDir: join(workspace, LOGIN_FOLDER) }),
    changed: () => {
      accountChanged?.();
      host()?.events.publish(ACCOUNT_CHANGED, {}).catch((error: unknown) => say(`${ACCOUNT_CHANGED} was not published: ${String(error)}`));
    },
    loginReplaced: () => {
      models.forget();
      loginReplaced();
    },
    ...(crewmates ? { crewmates } : {}),
  });
  const models = crewModels({ host, email: account.email, say });
  const own = agentFolder({ workspace, host, say });
  const look = (): void => void models.look().catch((error: unknown) => say(`the table of models was not read: ${String(error)}`));
  return {
    start: { instructions: instructions.forFolder, models, documents: briefDocuments({ instructions: instructions.forFolder }) },
    specialists: specialists({ workspace, instructions, say }),
    account,
    handlers: account.handlers,
    withInstructions: ({ firstmate, crewmate }) => ({
      firstmate: () => {
        const isOn = general();
        const pieces = instructions.common(isOn);
        return { ...firstmate(), crew_instructions: pieces && [{ from: { kind: "frame" }, text: `${isOn ? FOR_GROUP_LEADER : FOR_GROUP_LEADER_ALONE}\n\n` }, ...pieces] };
      },
      crewmate,
    }),
    async connected(pomade) {
      pomade.state.onChange(look);
      await pomade.events.subscribe(AGENTS_READY, () => void own.claim());
      for (const event of ROSTER_EVENTS) await pomade.events.subscribe(event, models.forget);
      look();
      void own.claim();
    },
    stop: account.stop,
  };
}
