// The models the crew runs on: Crew's table from Settings, the first mates' own row, and what the Agents app says of the
// limits before a start. That app does not list `Agents/Crew-agent` among its agents, so Crew finds the account by its
// e-mail and asks for the agents of the workspace on that same account.

import type { JsonValue } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { EngineModels, EngineRoom } from "../../engine/contract.ts";
import { FALLBACK, FIRST_MATE_MODEL_KEY, firstMatePickOf, LEVELS, MODEL_TABLE_KEY, modelTableOf } from "../../tasks/models.ts";
import { AGENTS_APP, isChoice, MODELS_CHOOSE } from "../../tasks/projectRoster.ts";

/** The Agents app's accounts with their limits: no parameters → `{ accounts }`. */
export const LIMITS_LIST = "limits.list";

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

type Account = { provider: string; email: string; agents: string[] };
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isAccount = (value: unknown): value is Account =>
  isObject(value) && typeof value.provider === "string" && typeof value.email === "string" && Array.isArray(value.agents) && value.agents.every((agent) => typeof agent === "string");

export function crewModels({ host, email, say, now = Date.now }: CrewModelsOptions): CrewModels {
  const tableOf = (levels: JsonValue | null, firstMate: JsonValue | null): ReturnType<EngineModels["table"]> => {
    const { low, medium, high, premium } = modelTableOf(levels);
    return { levels: { low: low[0], medium: medium[0], high: high[0], premium: premium[0] }, firstmate: firstMatePickOf(firstMate, { low, medium, high, premium }), fallback: FALLBACK };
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
    const [levels, firstMate] = await Promise.all([pomade.state.get(MODEL_TABLE_KEY), pomade.state.get(FIRST_MATE_MODEL_KEY)]);
    const read = tableOf(levels, firstMate);
    if (JSON.stringify(read) === JSON.stringify(table)) return;
    table = read;
    forget();
  };

  const ask = async (): Promise<EngineRoom | undefined> => {
    const pomade = host();
    const whose = (await email())?.toLowerCase();
    if (!pomade || whose === undefined) return undefined;
    const call = (method: string, params: JsonValue): Promise<JsonValue> => pomade.apps.call(AGENTS_APP, method, params, { timeoutMs: ANSWER_WITHIN_MS });
    const listed = await call(LIMITS_LIST, null);
    const accounts = isObject(listed) && Array.isArray(listed.accounts) ? listed.accounts.filter(isAccount) : [];
    const [same, another] = accounts.filter((each) => each.provider === "claude" && each.email.toLowerCase() === whose);
    // Of two organisations with one e-mail, nobody can tell which is the crew's.
    if (!same || another || same.agents.length === 0) return undefined;
    const models = [...new Set(LEVELS.map((level) => table.levels[level].model))];
    const choices = await Promise.all(models.map(async (model) => ({ model, choice: await call(MODELS_CHOOSE, { model, agents: same.agents }) })));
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
