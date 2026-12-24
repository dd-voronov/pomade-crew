import type { HostAccount } from "@core/accounts/hostAccount";
import type { CoreServices } from "@core/coreServices";
import type { HostRouting } from "@core/routing/hostRouting";
import type { ThinkingLevel } from "@core/session/session";
import { parseOfferingKey } from "@shared/modelSlots";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";
import type { EngineModels, EngineRoom } from "../../../src/engine/contract";
import { ACCOUNT } from "./firstStart";

const LEVELS = ["low", "medium", "high", "premium"] as const;
const EFFORTS: readonly ThinkingLevel[] = ["low", "medium", "high", "xhigh"];

/** How often a limit that holds work back is asked about again, so that work goes on when it is lifted early. */
const ASK_AGAIN_MS = 60_000;
/** How long a model is left alone when nobody knows when its limit resets. */
const UNKNOWN_RESET_MS = 10 * 60_000;

/** The model's own name, without the window a table may ask for: `opus[1m]` → `opus`. */
const bare = (model: string): string => model.replace(/\[.*\]$/, "");
const wordsOf = (id: string): string[] => id.toLowerCase().split(/[-._]/);

/** The served model a table's name stands for: that very one, else the newest of its family. */
export function servedFor(model: string, served: readonly string[]): string | undefined {
  const name = bare(model);
  if (served.includes(name)) return name;
  const family = wordsOf(name).find((word) => /^[a-z]+$/.test(word) && word !== "claude");
  const versionOf = (id: string): number[] =>
    wordsOf(id)
      .filter((word) => /^\d{1,3}$/.test(word))
      .map(Number);
  const newer = (a: number[], b: number[]): number => {
    for (let at = 0; at < Math.max(a.length, b.length); at += 1) {
      const by = (a[at] ?? 0) - (b[at] ?? 0);
      if (by !== 0) return by;
    }
    return 0;
  };
  return served
    .filter((id) => family !== undefined && wordsOf(id).includes(family))
    .sort((a, b) => newer(versionOf(b), versionOf(a)) || a.length - b.length)[0];
}

/** The effort as the core has it: Claude Code's `max` is above what it opens a session at. */
export const effortOf = (effort: string): ThinkingLevel | undefined =>
  effort === "max" ? "xhigh" : EFFORTS.find((each) => each === effort);

type Services = Pick<CoreServices, "slots" | "settings" | "quota"> & {
  servedModels: Pick<CoreServices["servedModels"], "read">;
  firstmate: Pick<CoreServices["firstmate"], "applyModelSetting">;
};

export type CrewModels = {
  routing: HostRouting;
  /** The core runs: its slots and its first mate take Crew's table from now on. */
  follow: (
    services: Services,
    hear: Parameters<HostAccount["attach"]>[0],
    /** Runs what comes from outside the core inside it. */
    inside: <T>(work: () => T) => T,
  ) => void;
  /** The served models may have changed. */
  look: () => void;
  stop: () => void;
};

/**
 * Crew's choice of models in one core. The table goes into the core's own
 * slot record, and what the Agents app says is used up into its readings, as
 * a limit of that one model: routing, the wait for a reset and the start
 * after it are then the core's own.
 */
export function crewModels(models: EngineModels, say: (words: string) => void): CrewModels {
  let core: { services: Services; hear: Parameters<HostAccount["attach"]>[0] } | undefined;
  let closed: string | undefined;
  /** Each limit laid over the readings, with the reset it was given. */
  const held = new Map<string, number>();
  const told = new Set<string>();
  let again: ReturnType<typeof setInterval> | undefined;
  /** Settles once the readings have all that was laid. */
  let laid: Promise<void> = Promise.resolve();
  /** A limit was lifted, and whoever weighed the models at that moment may have missed it. */
  let lifted = false;
  let lastSaid = "";

  const tellOnce = (words: string): void => {
    if (words !== lastSaid) say(words);
    lastSaid = words;
  };

  /** The models with nothing left, by the last word on them. */
  let spent: ReadonlySet<string> = new Set();
  /** The first mate's own row, or Normal's while its model is used up. */
  const matePick = () => {
    const { levels, firstmate } = models.table();
    return spent.has(firstmate.model) && !spent.has(levels.medium.model)
      ? levels.medium
      : firstmate;
  };

  const apply = (): void => {
    if (!core) return;
    const { slots, settings, servedModels, firstmate } = core.services;
    const { levels } = models.table();
    const { models: listed, byName } = slots.view();
    const served = [...listed, ...byName].flatMap(({ provider, id }) =>
      provider === CLAUDE_PROVIDER_ID ? [id] : [],
    );
    if (served.length === 0) return;
    const wanted = LEVELS.map((level) => ({
      level,
      id: servedFor(levels[level].model, served),
      effort: effortOf(levels[level].effort),
    }));
    const lost = wanted.filter(({ id }) => id === undefined).map(({ level }) => levels[level].model);
    if (lost.length > 0) tellOnce(`the account does not serve ${[...new Set(lost)].join(", ")}`);
    for (const id of new Set(served)) {
      const key = `${CLAUDE_PROVIDER_ID}/${id}`;
      const has = slots.slotsOf(parseOfferingKey(key));
      for (const { level, id: chosen, effort } of wanted) {
        const on = chosen === id;
        if (has.includes(level) !== on) slots.setSlotMembership(key, level, on);
        if (!on) continue;
        const row = [...listed, ...byName].find((model) => model.id === id);
        const takes = row?.reasoningCapabilities?.levels ?? [];
        const choice = effort !== undefined && takes.includes(effort) ? effort : null;
        const now = slots.reasoningChoice(parseOfferingKey(key), level) ?? null;
        if (now !== choice) slots.setReasoning(key, level, choice);
      }
    }
    const now = settings.getFirstmateModel();
    // Until the account's own list is read the core goes by the one it was shipped with, which may not know the
    // newest models: a change to an older one and back would send the whole conversation anew, twice.
    const stands =
      now?.provider === CLAUDE_PROVIDER_ID && servedModels.read(ACCOUNT) === undefined
        ? [now.id]
        : [];
    const mate = servedFor(matePick().model, [...served, ...stands]);
    if (mate !== undefined && (now?.provider !== CLAUDE_PROVIDER_ID || now.id !== mate))
      void firstmate
        .applyModelSetting({ provider: CLAUDE_PROVIDER_ID, id: mate })
        .catch((error: unknown) => say(`the first mate did not take ${mate}: ${String(error)}`));
  };

  const look = (): void => {
    try {
      apply();
    } catch (error) {
      say(`the table of models was not taken: ${String(error)}`);
    }
  };

  /** Lays what was said of the models over the readings; true when anything changed. */
  const lay = (room: EngineRoom, hear: Parameters<HostAccount["attach"]>[0]): boolean => {
    const now = Date.now();
    const used = new Map<string, number | null>(
      room.used.map(({ model, resetsAt }) => [`model:${bare(model)}`, resetsAt] as const),
    );
    let changed = false;
    const tell = (windowId: string, reading: { resetsAt?: number }): void => {
      changed = true;
      const status = reading.resetsAt === undefined ? "allowed" : "rejected";
      hear({ accountId: ACCOUNT, reading: { status, windowId, ...reading } });
    };
    for (const [windowId, resetsAt] of used) {
      const before = held.get(windowId);
      const until =
        resetsAt !== null && resetsAt > now
          ? resetsAt
          : before !== undefined && before - now > ASK_AGAIN_MS
            ? before
            : now + UNKNOWN_RESET_MS;
      if (before === until) continue;
      held.set(windowId, until);
      tell(windowId, { resetsAt: until });
    }
    // What an earlier run of the core laid there may still stand.
    const all = LEVELS.map((level) => `model:${bare(models.table().levels[level].model)}`);
    for (const windowId of new Set([...held.keys(), ...all.filter((each) => !told.has(each))])) {
      told.add(windowId);
      if (used.has(windowId)) continue;
      if (held.delete(windowId)) lifted = true;
      tell(windowId, {});
    }
    return changed;
  };

  const readAgain = async (quota: Services["quota"]): Promise<void> => {
    // The first may have been under way before; the second reads what was laid.
    await quota.refresh("pushed");
    await quota.refresh("pushed");
  };

  const ready = async (): Promise<void> => {
    try {
      apply();
      const room = await models.room();
      // With nobody to tell, the table alone holds.
      closed = room?.closed;
      spent = new Set(room?.used.map(({ model }) => model));
      apply();
      if (!room || !core) return;
      if (lay(room, core.hear)) laid = readAgain(core.services.quota);
      // Also for one that laid nothing: the readings may not have yet what another did.
      await laid;
    } catch (error) {
      say(`the models were not looked at: ${String(error)}`);
    }
  };

  return {
    routing: {
      ready,
      refuses: () => closed,
      levels: (asked) => [asked, ...models.table().fallback[asked]],
      firstmateEffort: () => effortOf(matePick().effort),
    },
    follow(services, hear, inside) {
      core = { services, hear };
      look();
      models.onChange(() => inside(() => void ready()));
      again = setInterval(() => {
        if (lifted) {
          lifted = false;
          void services.quota.refresh("pushed");
        }
        if (held.size > 0 || closed !== undefined) void ready();
      }, ASK_AGAIN_MS);
      again.unref();
    },
    look,
    stop: () => {
      clearInterval(again);
      core = undefined;
    },
  };
}
