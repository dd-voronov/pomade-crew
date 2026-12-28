// Writes the summary of a conversation that ended: a run of Claude Code of its own, on a copy of the finished
// conversation, which folds it once and ends. No Group Leader and nobody of the crew writes it. The run has no tools, no
// place among the crewmates and no tab, and the copy is not saved, so no list of sessions ever has it: a saved copy
// would repeat the usage of the whole conversation, and the Agents app would count that twice. Its own answer says what
// it cost, on top of what the transcript says the conversation had cost by then.
//
// The summary is a short one for the Owner (`forOwner` in `foldTexts.ts`), asked for and taken by two hooks of this run
// alone. It is written by the model of Simple tasks; one that does not hold the conversation, or that the account does
// not have, leaves it to the next level's. The hooks of the group's folder are left out with its other settings; those of the person's agent stay, since
// its settings may hold how it signs in.

import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

import type { JsonValue } from "pomade-kit/protocol";

import { forOwner } from "../../mates/foldTexts.ts";
import { candidatesOf, MODEL_TABLE_KEY, modelTableOf, type ModelPick } from "../../tasks/models.ts";
import { claudeOf, NO_MODEL, NOT_FOUND, NOT_SERVED, runClaude } from "../claudeOnce.ts";
import { whenThere } from "../taskFiles.ts";
import type { Summary } from "./conversations.ts";

/**
 * `later`: nothing is wrong with the conversation, the account cannot serve now or Claude Code is not there.
 * `never`: another run of it would end the same.
 */
export type SummaryRun = { ok: true; summary: Summary } | { ok: false; later: boolean; never?: true; reason: string };
/** Ends early, with everything it started, once `signal` says so. */
export type RunSummary = (transcript: string, signal: AbortSignal) => Promise<SummaryRun>;

/** A long conversation takes a minute or two. */
const RUN_MS = 6 * 60_000;
/** Claude Code's words when the conversation is one it does not fold: of one exchange, or too long for the last model. */
const TOO_SHORT = /not enough messages/i;
const TOO_LONG = /too long|context (?:window|length)/i;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The folder a conversation went on in, and what it had cost when Claude Code left it last. */
async function placeOf(transcript: string): Promise<{ cwd?: string; costUsd: number }> {
  const place: { cwd?: string; costUsd: number } = { costUsd: 0 };
  for await (const line of createInterface({ input: createReadStream(transcript, "utf8"), crlfDelay: Infinity })) {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isObject(record) || record.isSidechain === true) continue;
    if (typeof record.cwd === "string") place.cwd ??= record.cwd;
    if (record.type === "cost-state" && typeof record.totalCostUSD === "number") place.costUsd = record.totalCostUSD;
  }
  return place;
}

const quoted = (path: string): string => `'${path.replaceAll("'", `'\\''`)}'`;
const hook = (command: string) => [{ hooks: [{ type: "command", command }] }];

/** The models a summary is asked of, in order: those of a Simple task in Settings. */
export const summaryModels = (state: () => { get: (key: string) => Promise<JsonValue | null | undefined> } | undefined) => async (): Promise<readonly ModelPick[]> => candidatesOf("low", modelTableOf(await state()?.get(MODEL_TABLE_KEY)));

/** `folder` is for the run's own files; runs come one at a time. */
export function summaryRuns({ folder, models, env = process.env, home = homedir(), runMs = RUN_MS }: { folder: string; models: () => Promise<readonly ModelPick[]>; env?: NodeJS.ProcessEnv; home?: string; runMs?: number }): RunSummary {
  const runOn = async (pick: ModelPick, transcript: string, signal: AbortSignal): Promise<SummaryRun & { next?: true }> => {
    // `<Claude Code's folder>/projects/<the folder's name>/<session>.jsonl`
    const [session, configDir] = [transcript.slice(transcript.lastIndexOf("/") + 1).replace(/\.jsonl$/, ""), dirname(dirname(dirname(transcript)))];
    const { cwd, costUsd: before } = await placeOf(transcript);
    if (cwd === undefined) return { ok: false, later: false, reason: "its transcript names no folder" };
    const claude = claudeOf(configDir, { env, home });
    if (claude === undefined) return { ok: false, later: true, reason: NOT_FOUND };
    const hasStopped = (): boolean => signal.aborted;
    if (hasStopped()) return { ok: false, later: true, reason: "Crew stopped" };

    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    try {
      const [words, told] = [join(folder, "instructions.txt"), join(folder, "summary.json")];
      writeFileSync(words, forOwner());
      const settings = { precomputeCompactionEnabled: false, hooks: { PreCompact: hook(`cat ${quoted(words)}`), PostCompact: hook(`cat > ${quoted(told)}`) } };
      const args = ["-p", "/compact", "--resume", session, "--fork-session", "--no-session-persistence", "--tools", "", "--strict-mcp-config", "--setting-sources", "user", "--settings", JSON.stringify(settings), "--output-format", "json", "--model", pick.model, "--effort", pick.effort];
      const { code, late, result, said } = await runClaude(claude, { args, cwd, runMs, signal });
      if (hasStopped()) return { ok: false, later: true, reason: "Crew stopped" };
      if (late) return { ok: false, later: false, reason: `Claude Code took longer than ${Math.round(runMs / 60_000)} minutes` };
      const summary = summaryIn(whenThere(() => readFileSync(told, "utf8")));
      if (summary !== undefined && code === 0) return { ok: true, summary: { text: summary, costUsd: typeof result?.total_cost_usd === "number" ? Math.max(0, Number((result.total_cost_usd - before).toFixed(6))) : null } };
      const isTooLong = TOO_LONG.test(said);
      const never = isTooLong || TOO_SHORT.test(said);
      const next = isTooLong || NO_MODEL.test(said);
      return { ok: false, later: !never && !next && NOT_SERVED.test(said), ...(never ? { never } : {}), ...(next ? { next } : {}), reason: said === "" ? "Claude Code gave no summary" : `Claude Code said: ${said}` };
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };

  return async (transcript, signal) => {
    let last: SummaryRun = { ok: false, later: false, reason: "no model is set for Simple tasks" };
    for (const pick of await models()) {
      const { next, ...run } = await runOn(pick, transcript, signal);
      last = run;
      if (next === undefined) break;
    }
    return last;
  };
}

/** The summary among what the hook was told, without the marks around it. */
function summaryIn(told: string | undefined): string | undefined {
  try {
    const { compact_summary: text } = JSON.parse(told ?? "{}") as { compact_summary?: unknown };
    const words = typeof text === "string" ? (/<summary>([\s\S]*?)<\/summary>/.exec(text)?.[1] ?? text).trim() : "";
    return words === "" ? undefined : words;
  } catch {
    return undefined;
  }
}
