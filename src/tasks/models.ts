// Which model and reasoning effort a crewmate starts with: the levels of difficulty, the model each level
// stands for, whose model a level takes when its own is used up, and which agents may be crewmates. The user
// changes the table and the agents in Settings; both are in Crew's state in Pomade, which its frames write and
// its backend reads. The levels and the order are Infinitary's (upstream `docs/routing.md`), but that Normal does not
// take Hard's model, a heavier one.

import type { JsonValue } from "pomade-kit/protocol";

export const LEVELS = ["low", "medium", "high", "premium"] as const;
export type Level = (typeof LEVELS)[number];

/** What a level is called on the screen and to the captain. */
export const LEVEL_NAMES: Record<Level, string> = { low: "Simple", medium: "Normal", high: "Hard", premium: "On demand" };

/** The level of a start that names none. */
export const DEFAULT_LEVEL: Level = "medium";

/** The levels whose models are tried after a level's own, in this order. */
export const FALLBACK: Record<Level, readonly Level[]> = { low: ["medium", "high"], medium: ["low"], high: ["medium"], premium: [] };

/** A model as `claude --model` takes it, and an effort as `claude --effort` does. */
export type ModelPick = { model: string; effort: string };

/** A level's models, best first. Only the first is used; the list is there for more than one. */
export type ModelTable = Record<Level, readonly [ModelPick, ...ModelPick[]]>;

export const STARTING_TABLE: ModelTable = {
  low: [{ model: "sonnet", effort: "medium" }],
  medium: [{ model: "opus", effort: "medium" }],
  high: [{ model: "fable", effort: "medium" }],
  premium: [{ model: "fable", effort: "xhigh" }],
};

/** The agents of the Roster that may be crewmates until the user ticks others. */
export const STARTING_AGENTS: readonly string[] = ["claude"];

/** Keys of Crew's state in Pomade. */
export const MODEL_TABLE_KEY = "modelsByLevel";
export const CREWMATE_AGENTS_KEY = "crewmateAgents";
/** What the Group Leaders run on, whatever the key's name; nothing saved: the model of Hard. */
export const GROUP_LEADER_MODEL_KEY = "firstMateModel";

/** What the workspace's First Mate runs on; nothing saved: the cheapest, which is enough for it. */
export const WORKSPACE_MATE_MODEL_KEY = "workspaceMateModel";
const WORKSPACE_MATE_START: ModelPick = { model: "haiku", effort: "low" };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isWord = (value: unknown): value is string => typeof value === "string" && value !== "";
const isPick = (value: unknown): value is ModelPick => isObject(value) && isWord(value.model) && isWord(value.effort);

/** The table as it was saved; a level with nothing usable saved has its starting model. */
export function modelTableOf(saved: JsonValue | null | undefined): ModelTable {
  const levels = isObject(saved) ? saved : {};
  const of = (level: Level): ModelTable[Level] => {
    const kept = levels[level];
    const [first, ...rest] = Array.isArray(kept) ? kept.filter(isPick) : [];
    return first ? [first, ...rest] : STARTING_TABLE[level];
  };
  return { low: of("low"), medium: of("medium"), high: of("high"), premium: of("premium") };
}

/** The Group Leaders' own row. Until it is saved it follows Hard. */
export const groupLeaderPickOf = (saved: JsonValue | null | undefined, table: ModelTable): ModelPick => (isPick(saved) ? { model: saved.model, effort: saved.effort } : table.high[0]);

/** The agents as they were saved. An empty list is a choice: no agent may be a crewmate. */
export function crewmateAgentsOf(saved: JsonValue | null | undefined): readonly string[] {
  return Array.isArray(saved) ? saved.filter(isWord) : STARTING_AGENTS;
}

/** What the Group Leaders run on, in order: their own row's model, then Normal's. */
export const groupLeaderCandidates = (pick: ModelPick, table: ModelTable): ModelPick[] => [pick, ...table.medium.slice(0, 1).filter(({ model }) => model !== pick.model)];

/** A model with its effort as somebody gives it; undefined when it is none. */
export const pickIn = (value: unknown): ModelPick | undefined => (isPick(value) ? { model: value.model, effort: value.effort } : undefined);
export const workspaceMatePickOf = (saved: JsonValue | null | undefined): ModelPick => pickIn(saved) ?? WORKSPACE_MATE_START;

/** What it runs on, in order: its own row's model, then those of Simple and Normal, each model once. */
export function workspaceMateCandidates(saved: JsonValue | null | undefined, table: ModelTable): ModelPick[] {
  const own = workspaceMatePickOf(saved);
  return [own, ...[table.low[0], table.medium[0]].filter(({ model }, at, all) => model !== own.model && all.findIndex((each) => each.model === model) === at)];
}

/** A pick to try for a level, and the level it is from. */
export type Candidate = ModelPick & { from: Level };

/** What a start of this level tries, in order: its own model, then those of the levels it may fall back to, each model once. */
export function candidatesOf(level: Level, table: ModelTable): Candidate[] {
  const tried = new Set<string>();
  return [level, ...FALLBACK[level]].flatMap((from) => {
    const [{ model, effort }] = table[from];
    if (tried.has(model)) return [];
    tried.add(model);
    return [{ model, effort, from }];
  });
}

/** The table to save after a pick. What a level keeps after its first model stays. */
export const withPick = (table: ModelTable, level: Level, pick: ModelPick): Record<string, ModelPick[]> =>
  Object.fromEntries(LEVELS.map((each) => [each, each === level ? [pick, ...table[each].slice(1)] : [...table[each]]]));
