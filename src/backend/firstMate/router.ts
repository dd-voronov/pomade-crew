// Finds the group a message of the Owner's is for. A model fills in a form, once for each message: which numbered
// pieces of it make a request, and which groups that request may be for. It has no tools, keeps no conversation and
// writes no word that reaches a group. Everything that follows from the form is code: one group named, the request goes
// there; none or several, the Owner is asked.

import { mkdirSync } from "node:fs";
import { homedir } from "node:os";

import type { JsonValue } from "pomade-kit/protocol";

import { MODEL_TABLE_KEY, type ModelPick, modelTableOf, WORKSPACE_MATE_MODEL_KEY, workspaceMateCandidates } from "../../tasks/models.ts";
import { type ClaudeEnd, claudeOf, NO_MODEL, NOT_FOUND, NOT_SERVED, runClaude } from "../claudeOnce.ts";
import { type Knowledge, shortened } from "./knows.ts";
import type { GroupName, SortedMessage } from "./record.ts";
import { againText, RULES, RULES_AGAIN, sortText } from "./routerTexts.ts";
import { cut, piecesOf as cutPieces, wordsOf } from "./segments.ts";

/** A run that takes longer has failed. */
const RUN_MS = 60_000;
const REPLY_MAX = 200;
const WHY_MAX = 200;
const GAVE_UP = "I could not tell which group this is for.";
/** Claude Code's words when the allowance, of the account or of one model, is used up. */
const USED_UP = /limit|credit|\b429\b/i;
const SIGNED_OUT = /log ?in|sign ?in|authenticat|api key|oauth|\b40[13]\b/i;

/** A message before this one, and where its parts went. */
export type Earlier = { text: string; reply?: string; parts: { words: string; to?: string; state: string }[] };
/** A request the Owner was asked about. `likely`: the ids of groups. */
export type Question = { id: string; words: string; likely: readonly string[]; why: string };
export type SortAsk = { message: string; knows: Knowledge; earlier: readonly Earlier[]; questions: readonly Question[] };
/** A request that groups sent back. */
export type AgainAsk = { words: string; knows: Knowledge; tried: readonly { group: string; name: string; said: string }[] };

/** `why`: no run is possible now, a sentence for the Owner. */
export type Routed<T> = ({ ok: true } & T) | { ok: false; why: string };
export type AgainAnswer = { to?: GroupName; likely: string[]; why: string; costUsd: number };

export type Router = {
  /** The parts of one message with where each goes. */
  sort: (ask: SortAsk, signal: AbortSignal) => Promise<Routed<{ sorted: SortedMessage }>>;
  /** The next group for one request, out of those that have not had it. */
  again: (ask: AgainAsk, signal: AbortSignal) => Promise<Routed<AgainAnswer>>;
};

/** One run of the model: what it is told and asked, and the form it fills in. */
export type Run = { rules: string; text: string; form: object; signal: AbortSignal };
/** `form` is absent when it gave none. `none`: no run is possible, for this model alone with `next`. */
export type RunEnd = { form?: unknown; said: string; costUsd: number } | { none: string; next: boolean };
export type AskModel = (pick: ModelPick, run: Run) => Promise<RunEnd>;

type Kept = { get: (key: string) => Promise<JsonValue | null | undefined> };
/** The models a message is sorted with, in order, from what is chosen in Settings. */
export const sortingModels = (state: () => Kept | undefined) => async (): Promise<readonly ModelPick[]> => workspaceMateCandidates(await state()?.get(WORKSPACE_MATE_MODEL_KEY), modelTableOf(await state()?.get(MODEL_TABLE_KEY)));

/** Runs of Claude Code on the login of `configDir`. `folder` is an empty one, so that no instructions lie on the way to it. */
export function modelRuns({ folder, configDir, env = process.env, home = homedir(), runMs = RUN_MS, ended }: { folder: string; configDir: string; env?: NodeJS.ProcessEnv; home?: string; runMs?: number; ended?: (end: ClaudeEnd) => void }): AskModel {
  return async ({ model, effort }, { rules, text, form, signal }) => {
    const claude = claudeOf(configDir, { env, home });
    if (!claude) return { none: `${NOT_FOUND}.`, next: false };
    mkdirSync(folder, { recursive: true });
    // No setting sources: the hooks of the login's folder would run and add their words. Its CLAUDE.md is not read with a system prompt of our own.
    const args = ["-p", "--system-prompt", rules, "--json-schema", JSON.stringify(form), "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--output-format", "json", "--model", model, "--effort", effort];
    const end = await runClaude(claude, { args, cwd: folder, input: text, runMs, signal });
    ended?.(end);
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

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const listIn = (form: unknown, name: string): Record<string, unknown>[] => (isObject(form) && Array.isArray(form[name]) ? form[name].filter(isObject) : []);
const textsIn = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : []);
const numbersIn = (value: unknown): number[] => (Array.isArray(value) ? value.filter((each): each is number => Number.isInteger(each)) : []);
const wordIn = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** A short name for each, which a model copies without a mistake: an id is long, and two groups may have one name. */
export const handleOf = (letter: string, at: number): string => `${letter}${at + 1}`;

const text = (description: string): object => ({ type: "string", description });
const list = (items: object, more: object = {}): object => ({ type: "array", items, ...more });
const form = (properties: Record<string, object>, required = Object.keys(properties)): object => ({ type: "object", properties, required, additionalProperties: false });

function sortForm(pieces: number, groups: readonly string[], questions: readonly string[]): object {
  const numbers = list({ type: "integer", minimum: 1, maximum: pieces }, { minItems: 1 });
  const group = { type: "string", enum: groups };
  return form(
    {
      // Asked for whenever there are questions, or the model leaves an answer among the requests.
      ...(questions.length > 0 ? { answers: list(form({ question: { type: "string", enum: questions }, group, pieces: numbers }), { description: "The open questions this message answers, or none" }) } : {}),
      requests: list(form({ pieces: numbers, why: text("What decides the group, or what is unclear. One short sentence to the captain as \"you\", in the language of the message"), groups: list(group, { description: "One when it is certain. When it is not, every group whose project could be meant. Empty when it could be any group" }) })),
      forMe: form({ pieces: numbers, reply: text("At most 200 characters, in the language of the message") }),
    },
    [...(questions.length > 0 ? ["answers"] : []), "requests"],
  );
}

/** The model's own sentence with the names of the groups where it wrote their handles. */
function named(sentence: string, groups: Knowledge["groups"]): string {
  return groups.reduce((words, { name }, at) => {
    const handle = handleOf("g", at);
    return words.replaceAll(`${name} (${handle})`, name).replaceAll(`${handle} ${name}`, name).replace(new RegExp(`\\b${handle}\\b`, "g"), () => name);
  }, sentence);
}

type Checked<T> = { value: T } | { refused: string };

/** What the form of `sort` comes to, or in words why it is not taken. */
export function checkSorted(given: unknown, { message, knows: { groups }, questions }: SortAsk): Checked<Omit<SortedMessage, "costUsd">> {
  const whole = cutPieces(message);
  const pieces = whole.map(({ text }) => text);
  const groupOf = (handle: string): GroupName | undefined => groups.find((_, at) => handleOf("g", at) === handle);
  const used = new Set<number>();
  const problems: string[] = [];
  const piecesOf = (value: unknown, what: string): number[] => {
    const numbers = numbersIn(value);
    if (numbers.length === 0) problems.push(`${what} names no pieces.`);
    for (const each of numbers) if (each < 1 || each > pieces.length) problems.push(`There is no piece ${each}.`);
    for (const each of numbers) used.add(each);
    return numbers;
  };
  const known = (handle: string): GroupName[] => {
    const group = groupOf(handle);
    if (!group) problems.push(`There is no group ${handle}.`);
    return group ? [{ id: group.id, name: group.name }] : [];
  };

  const parts = listIn(given, "requests").map(({ pieces: numbers, groups: handles, why }) => ({ numbers: piecesOf(numbers, "A request"), groups: [...new Set(textsIn(handles))].flatMap(known), why: shortened(named(wordIn(why), groups), WHY_MAX) }));
  const answers = listIn(given, "answers").flatMap(({ question, group, pieces: numbers }) => {
    const asked = questions.find((_, at) => handleOf("q", at) === question);
    if (!asked) problems.push(`There is no open question ${wordIn(question)}.`);
    const [to] = known(wordIn(group));
    const added = piecesOf(numbers, "An answer");
    return asked && to ? [{ request: asked.id, to, added: wordsOf(pieces, added) }] : [];
  });
  if (new Set(answers.map(({ request }) => request)).size < answers.length) problems.push("A question has two answers.");
  const forMe = isObject(given) && isObject(given.forMe) ? given.forMe : undefined;
  const taken = new Set(used);
  const sentenceOf = (piece: number): number | undefined => whole[piece - 1]?.sentence;
  const mine = (forMe ? piecesOf(forMe.pieces, "forMe") : []).filter((each) => {
    // What a group or the captain hears of anyway needs no word on it.
    if (taken.has(each)) return false;
    // No sentence is divided between a group and the First Mate: "Tomatoes: when do we plant them?" is of no use without its beginning.
    const same = parts.filter(({ numbers }) => numbers.some((piece) => sentenceOf(piece) === sentenceOf(each)));
    for (const { numbers } of same) numbers.push(each);
    return same.length === 0;
  });
  const reply = named(wordIn(forMe?.reply), groups);
  if (forMe && reply === "") problems.push("forMe has no reply.");
  const left = pieces.flatMap((_, at) => (used.has(at + 1) ? [] : [at + 1]));
  if (left.length > 0) problems.push(`Nothing has the ${left.length === 1 ? "piece" : "pieces"} ${left.join(", ")}. Each piece belongs somewhere.`);
  if (problems.length > 0) return { refused: [...new Set(problems)].join(" ") };

  // What is for one group goes there as one message: the leader sees how its parts belong together.
  const byGroup = new Map<string, { numbers: number[]; to: GroupName }>();
  const requests: { first: number; request: SortedMessage["requests"][number] }[] = [];
  for (const { numbers, groups: named, why } of parts) {
    const [to] = named;
    if (to && named.length === 1) byGroup.set(to.id, { to, numbers: [...(byGroup.get(to.id)?.numbers ?? []), ...numbers] });
    else requests.push({ first: Math.min(...numbers), request: { words: wordsOf(pieces, numbers), goes: { asks: { likely: named.map(({ id }) => id), why: why === "" ? GAVE_UP : why } } } });
  }
  for (const { to, numbers } of byGroup.values()) requests.push({ first: Math.min(...numbers), request: { words: wordsOf(pieces, numbers), goes: { to, by: "first-mate" } } });
  return {
    value: {
      requests: requests.sort((a, b) => a.first - b.first).map(({ request }) => request),
      answers,
      ...(mine.length > 0 ? { toMe: [wordsOf(pieces, mine)], reply: shortened(reply, REPLY_MAX) } : {}),
    },
  };
}

/** `models`: what is tried, in order, while the account does not have one. */
export function routerOf({ ask, models }: { ask: AskModel; models: () => Promise<readonly ModelPick[]> }): Router {
  /** Twice at most: the second time it reads why the first form was not taken. `undefined`: neither was. */
  const filled = async <T>(run: Run, check: (form: unknown) => Checked<T>): Promise<Routed<{ value: T | undefined; costUsd: number }>> => {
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
  };

  return {
    async sort(given, signal) {
      const { message, knows, questions } = given;
      const handles = knows.groups.map((_, at) => handleOf("g", at));
      const toOwner = (why: string, costUsd: number): SortedMessage => ({ requests: [{ words: message.trim(), goes: { asks: { likely: [], why } } }], answers: [], costUsd });
      if (handles.length === 0) return { ok: true, sorted: toOwner("There is no group yet that could take it.", 0) };
      const run: Run = { rules: RULES, text: sortText(given), form: sortForm(cut(message).length, handles, questions.map((_, at) => handleOf("q", at))), signal };
      const end = await filled(run, (form) => checkSorted(form, given));
      if (!end.ok) return end;
      return { ok: true, sorted: end.value ? { ...end.value, costUsd: end.costUsd } : toOwner(GAVE_UP, end.costUsd) };
    },
    async again({ words, knows, tried }, signal) {
      const left = { ...knows, groups: knows.groups.filter(({ id }) => tried.every(({ group }) => group !== id)) };
      if (left.groups.length === 0) return { ok: true, likely: [], why: "No other group is left that could take it.", costUsd: 0 };
      const handles = left.groups.map((_, at) => handleOf("g", at));
      const run: Run = { rules: RULES_AGAIN, text: againText({ words, knows: left, tried }), form: form({ why: text("What decides the group, or what is unclear. One short sentence to the captain as \"you\", in the language of the request"), groups: list({ type: "string", enum: handles }) }), signal };
      const end = await filled(run, (given) => {
        const handles = [...new Set(textsIn(isObject(given) ? given.groups : undefined))];
        const groups = handles.flatMap((handle) => left.groups.filter((_, at) => handleOf("g", at) === handle));
        if (groups.length < handles.length) return { refused: "It names a group that is not in the list." };
        return { value: { groups, why: shortened(named(wordIn(isObject(given) ? given.why : ""), left.groups), WHY_MAX) } };
      });
      if (!end.ok) return end;
      const { groups = [], why = "" } = end.value ?? {};
      const [to] = groups;
      return { ok: true, ...(to && groups.length === 1 ? { to: { id: to.id, name: to.name } } : {}), likely: groups.map(({ id }) => id), why: why === "" ? GAVE_UP : why, costUsd: end.costUsd };
    },
  };
}
