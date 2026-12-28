// The First Mate's runs of a model: Claude Code, asked once for a form to fill in, with no session of its own. A run has
// no tools, or reading tools that are locked out of what it is not to see (`readingLock.ts`).

import { mkdirSync } from "node:fs";
import { homedir } from "node:os";

import type { JsonValue } from "pomade-kit/protocol";

import { MODEL_TABLE_KEY, type ModelPick, modelTableOf, WORKSPACE_MATE_MODEL_KEY, workspaceMateCandidates } from "../../tasks/models.ts";
import { type ClaudeEnd, claudeOf, NO_MODEL, NOT_FOUND, NOT_SERVED, runClaude } from "../claudeOnce.ts";
import { locked, type Reading } from "./readingLock.ts";

/** A run that takes longer has failed. */
const RUN_MS = 60_000;
/** One that opens files. */
const READING_MS = 120_000;
/** Claude Code's words when the allowance, of the account or of one model, is used up. */
const USED_UP = /limit|credit|\b429\b/i;
const SIGNED_OUT = /log ?in|sign ?in|authenticat|api key|oauth|\b40[13]\b/i;

/** `why`: no run is possible now, a sentence for the Owner. */
export type Routed<T> = ({ ok: true } & T) | { ok: false; why: string };

/** One run of the model: what it is told and asked, the form it fills in, and what it may read; without `reading` it has no tools. */
export type Run = { rules: string; text: string; form: object; reading?: Reading; signal: AbortSignal };
/** `form` is absent when it gave none. `none`: no run is possible, for this model alone with `next`. */
export type RunEnd = { form?: unknown; said: string; costUsd: number } | { none: string; next: boolean };
export type AskModel = (pick: ModelPick, run: Run) => Promise<RunEnd>;
export type Models = () => Promise<readonly ModelPick[]>;

type Kept = { get: (key: string) => Promise<JsonValue | null | undefined> };
/** The models a run is tried with, in order, from what is chosen in Settings. */
export const mateModels = (state: () => Kept | undefined): Models => async () => workspaceMateCandidates(await state()?.get(WORKSPACE_MATE_MODEL_KEY), modelTableOf(await state()?.get(MODEL_TABLE_KEY)));

export type ModelRunsOptions = {
  /** An empty one, so that no instructions lie on the way to it. A run that reads is in the workspace instead. */
  folder: string;
  /** Whose login it is. */
  configDir: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  runMs?: number;
  ended?: (end: ClaudeEnd, pick: ModelPick) => void;
};

export function modelRuns({ folder, configDir, env = process.env, home = homedir(), runMs, ended }: ModelRunsOptions): AskModel {
  return async (pick, { rules, text, form, reading, signal }) => {
    const { model, effort } = pick;
    const claude = claudeOf(configDir, { env, home });
    if (!claude) return { none: `${NOT_FOUND}.`, next: false };
    mkdirSync(folder, { recursive: true });
    // No setting sources: the hooks of the login's folder would run and add their words. No CLAUDE.md is read with them or with a system prompt of our own.
    const args = ["-p", "--system-prompt", rules, "--json-schema", JSON.stringify(form), "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--output-format", "json", "--model", model, "--effort", effort];
    const run = reading ? locked(claude, args, { ...reading, login: configDir }) : { claude, args: [...args, "--tools", ""], cwd: folder };
    const end = await runClaude(run.claude, { args: run.args, cwd: run.cwd, input: text, runMs: runMs ?? (reading ? READING_MS : RUN_MS), signal });
    ended?.(end, pick);
    const { code, late, result, said } = end;
    const costUsd = typeof result?.total_cost_usd === "number" ? result.total_cost_usd : 0;
    if (signal.aborted) return { none: "Crew stopped.", next: false };
    if (late) return { said: "it took too long", costUsd };
    if (code === 0 && result?.structured_output !== undefined) return { form: result.structured_output, said, costUsd };
    if (NO_MODEL.test(said)) return { none: `This account does not have the model ${model}.`, next: true };
    if (USED_UP.test(said)) return { none: "The allowance is used up.", next: true };
    if (SIGNED_OUT.test(said)) return { none: "Claude is signed out.", next: false };
    if (NOT_SERVED.test(said)) return { none: `Claude does not answer now: ${said}`, next: false };
    return { said, costUsd };
  };
}

/** What a form comes to, or in words why it is not taken. */
export type Checked<T> = { value: T } | { refused: string };

/**
 * A form that passes its check. The model is asked twice at most: the second time it reads why the first form was not
 * taken. `undefined`: neither was. The next model is tried while the account does not have one.
 */
export async function filled<T>({ ask, models }: { ask: AskModel; models: Models }, run: Run, check: (form: unknown) => Checked<T>): Promise<Routed<{ value: T | undefined; costUsd: number }>> {
  let costUsd = 0;
  let refused = "";
  let none = "No model is set for the First Mate.";
  const picks = [...(await models())];
  for (let tries = 0; tries < 2; ) {
    const [pick] = picks;
    if (!pick) return { ok: false, why: none };
    const end = await ask(pick, refused === "" ? run : { ...run, text: `${run.text}\n\nYour last form was not taken. ${refused} Fill in the whole form again.` });
    if ("none" in end) {
      none = end.none;
      if (!end.next) return { ok: false, why: none };
      picks.shift();
      continue;
    }
    tries += 1;
    costUsd += end.costUsd;
    const checked = end.form === undefined ? { refused: `There was none: ${end.said}.` } : check(end.form);
    if ("value" in checked) return { ok: true, value: checked.value, costUsd };
    refused = checked.refused;
  }
  return { ok: true, value: undefined, costUsd };
}

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
export const listIn = (form: unknown, name: string): Record<string, unknown>[] => (isObject(form) && Array.isArray(form[name]) ? form[name].filter(isObject) : []);
export const textsIn = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : []);
export const wordIn = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export const text = (description: string): object => ({ type: "string", description });
export const list = (items: object, more: object = {}): object => ({ type: "array", items, ...more });
export const form = (properties: Record<string, object>, required = Object.keys(properties)): object => ({ type: "object", properties, required, additionalProperties: false });
