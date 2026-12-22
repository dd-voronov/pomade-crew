// What Crew asks the Agents app (`pomade-agents`, its `docs/CONTRACTS.md` "The project roster" and "Model
// choice"): the agents a project offers with their models, efforts and limits, and the agent to start on a
// model. The shapes hold the fields Crew reads, and the guards check those alone.

export const AGENTS_APP = "pomade-agents";
/** `{ project? }` → `ProjectRoster`; without a project, every agent of the workspace. */
export const ROSTER_OPTIONS = "roster.options";
/** `ChooseRequest` → `Choice`. */
export const MODELS_CHOOSE = "models.choose";
/** The Agents app's events after which its answers may differ. Limits also change with the clock. */
export const ROSTER_EVENTS = [`${AGENTS_APP}:roster.changed`, `${AGENTS_APP}:limits.changed`, `${AGENTS_APP}:models.changed`] as const;

/** Why an agent or a model cannot be started now. A code this version does not know is a refusal like the others. */
export type Refused = {
  /** `used-up` is the one after which another model is tried; `not-read-yet` passes by itself in a moment. */
  code: string;
  /** ISO 8601, with `used-up`: when a start is possible again; null when that is not known. */
  resetsAt: string | null;
  reason: string;
};

export type RosterModel = {
  model: string;
  name: string;
  /** Lightest first; `[]`: it takes none; null: not known. */
  efforts: string[] | null;
  blocked: Refused | null;
  /** 0 to 100, unrounded; null while blocked, or when not known. */
  leftPercent: number | null;
};
export type RosterAgentOption = {
  agent: string;
  name: string;
  provider: string;
  account: string | null;
  blocked: Refused | null;
  /** null: not known. */
  models: RosterModel[] | null;
};
/** `name` is the one the user gave it. The id is opaque and is never shown. */
export type RosterAccount = { id: string; name: string | null; plan: string | null };
export type ProjectRoster = { agents: RosterAgentOption[]; accounts: RosterAccount[] };

export type ChooseRequest = { project: string; model: string; agents: string[] };
export type Choice = { chosen: true; agent: string; band: string; leftPercent: number | null } | ({ chosen: false } & Refused);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);
const isPercent = (value: unknown): value is number | null => value === null || typeof value === "number";
const isRefused = (value: unknown): value is Refused => isObject(value) && isText(value.code) && isTextOrNull(value.resetsAt) && isText(value.reason);
const isModel = (value: unknown): value is RosterModel =>
  isObject(value) && isText(value.model) && isText(value.name) && (value.efforts === null || (Array.isArray(value.efforts) && value.efforts.every(isText))) && (value.blocked === null || isRefused(value.blocked)) && isPercent(value.leftPercent);
const isAgent = (value: unknown): value is RosterAgentOption =>
  isObject(value) &&
  isText(value.agent) &&
  isText(value.name) &&
  isText(value.provider) &&
  isTextOrNull(value.account) &&
  (value.blocked === null || isRefused(value.blocked)) &&
  (value.models === null || (Array.isArray(value.models) && value.models.every(isModel)));
const isAccount = (value: unknown): value is RosterAccount => isObject(value) && isText(value.id) && isTextOrNull(value.name) && isTextOrNull(value.plan);

export const isProjectRoster = (value: unknown): value is ProjectRoster => isObject(value) && Array.isArray(value.agents) && value.agents.every(isAgent) && Array.isArray(value.accounts) && value.accounts.every(isAccount);

export const isChoice = (value: unknown): value is Choice => isObject(value) && (value.chosen === true ? isText(value.agent) && isText(value.band) && isPercent(value.leftPercent) : value.chosen === false && isRefused(value));
