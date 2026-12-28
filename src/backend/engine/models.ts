// The models the crew runs on: Crew's table from Settings, the Group Leaders' own row, and what the Agents app says of the
// limits before a start. That app does not list `Agents/Crew-agent` among its agents, so Crew finds the account by its
// e-mail and asks for the agents of the workspace on that same account.

import type { JsonValue } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { EngineModels, EngineRoom } from "../../engine/contract.ts";
import { FALLBACK, GROUP_LEADER_MODEL_KEY, groupLeaderPickOf, LEVELS, MODEL_TABLE_KEY, modelTableOf } from "../../tasks/models.ts";
import { AGENTS_APP, agentsOnAccount, isChoice, LIMITS_LIST, MODELS_CHOOSE } from "../../tasks/projectRoster.ts";

/** One answer serves the starts of all groups for this long. */
const HOLDS_MS = 5000;
const ANSWER_WITHIN_MS = 5000;

export type CrewModelsOptions = {
  /** Pomade; undefined while it is away. */
  host: () => { state: Pick<HostClient["state"], "get">; apps: Pick<HostClient["apps"], "call"> } | undefined;
  /** Whose login the crew works on. */
  email: () => Promise<string | undefined>;
  say: (words: string) => void;
  now?: () => number;
};

export type CrewModels = EngineModels & {
  /** Reads the table anew, and tells the engines when it is another one. */
  look: () => Promise<void>;
  /** What the Agents app said is out of date: the engines ask again, so that work waiting for a limit starts. */
  forget: () => void;
};

export function crewModels({ host, email, say, now = Date.now }: CrewModelsOptions): CrewModels {
  const tableOf = (levels: JsonValue | null, groupLeader: JsonValue | null): ReturnType<EngineModels["table"]> => {
    const { low, medium, high, premium } = modelTableOf(levels);
    return { levels: { low: low[0], medium: medium[0], high: high[0], premium: premium[0] }, firstmate: groupLeaderPickOf(groupLeader, { low, medium, high, premium }), fallback: FALLBACK };
  };
  let table = tableOf(null, null);
  const hearers: (() => void)[] = [];
  let answer: { at: number; room: Promise<EngineRoom | undefined> } | undefined;
  let lastSaid = "";
  const sayOnce = (words: string): void => {
    if (words !== "" && words !== lastSaid) say(words);
    lastSaid = words;
  };

  const forget = (): void => {
    answer = undefined;
    for (const hear of hearers) hear();
  };

  const look = async (): Promise<void> => {
    const pomade = host();
    if (!pomade) return;
    const [levels, groupLeader] = await Promise.all([pomade.state.get(MODEL_TABLE_KEY), pomade.state.get(GROUP_LEADER_MODEL_KEY)]);
    const read = tableOf(levels, groupLeader);
    if (JSON.stringify(read) === JSON.stringify(table)) return;
    table = read;
    forget();
  };

  const ask = async (): Promise<EngineRoom | undefined> => {
    const pomade = host();
    const whose = await email();
    if (!pomade || whose === undefined) return undefined;
    const call = (method: string, params: JsonValue): Promise<JsonValue> => pomade.apps.call(AGENTS_APP, method, params, { timeoutMs: ANSWER_WITHIN_MS });
    const agents = agentsOnAccount(await call(LIMITS_LIST, null), whose);
    if (agents.length === 0) return undefined;
    const models = [...new Set([...LEVELS.map((level) => table.levels[level].model), table.firstmate.model])];
    const choices = await Promise.all(models.map(async (model) => ({ model, choice: await call(MODELS_CHOOSE, { model, agents }) })));
    const room: EngineRoom = { used: [] };
    for (const { model, choice } of choices) {
      if (!isChoice(choice)) throw new Error("its answer cannot be read");
      if (choice.chosen || choice.code === "not-read-yet") continue;
      if (choice.code === "used-up") room.used.push({ model, resetsAt: choice.resetsAt === null ? null : Date.parse(choice.resetsAt) || null });
      else if (choice.code === "unknown-model") sayOnce(`the Agents app does not know the model ${model}`);
      else room.closed = choice.reason;
    }
    return room;
  };

  return {
    table: () => table,
    onChange: (hear) => void hearers.push(hear),
    look,
    forget,
    async room() {
      // A frame's change is heard as well; this one is for a change that was missed.
      await look().catch((error: unknown) => sayOnce(`the table of models was not read: ${String(error)}`));
      if (!answer || now() - answer.at >= HOLDS_MS)
        answer = {
          at: now(),
          room: ask().catch((error: unknown) => {
            sayOnce(`the Agents app was not asked for the model, Crew's table holds: ${error instanceof Error ? error.message : String(error)}`);
            return undefined;
          }),
        };
      return answer.room;
    },
  };
}
