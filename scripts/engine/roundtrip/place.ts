// Where the scripts of the round trip run: a made-up workspace, in the box's home unless one is given, with a Pomade that is only a list of
// projects, Anthropic's API as a stand-in on this Mac, and Crew's own manager of engines over the built engine.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import type { ProjectCreateParams } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import { seedClaudeFolderLogin, writeMockClaudeClient } from "../../../engine/tests/e2e/mockClaudeClient.ts";
import { answerText, beginAnthropicStream, finishAnthropicStream, startStubApi, type StubRequest, writeAnthropicText, writeAnthropicToolUse } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { type Card, onStage } from "../../../engine/src/shared/cards.ts";
import { type EnginesOptions, enginesOf } from "../../../src/backend/engine/engines.ts";
import { gitOf } from "../../../src/backend/git.ts";
import type { Engine, EngineCode, EngineTexts } from "../../../src/engine/contract.ts";
import type { GroupList, GroupProject } from "../../../src/groups/api.ts";

export const [built = "", client = ""] = process.argv.slice(2);
/** The box's home: what the scripts themselves need lies there. */
export const home = process.env.CREW_TRIP_HOME ?? "";
/** `--workspace` names one that a Pomade has open; else it is made in the box. */
export const workspace = process.env.CREW_TRIP_WORKSPACE ?? join(home, "workspace");
export const claudeFolder = join(workspace, "Agents/Crew-agent");
const trace = join(home, "../trace.jsonl");
/** Where git writes down each of its own runs. */
const gitRuns = join(home, "../git-runs");

const since = Date.now();
export const say = (words: string): void => console.log(`${((Date.now() - since) / 1000).toFixed(1)} s  ${words}`);
const failures: string[] = [];
export const expect = (what: string, held: boolean): void => {
  say(`${held ? "ok    " : "FAILED"}  ${what}`);
  if (!held) failures.push(what);
};
export const megabytes = (bytes: number): number => Math.round(bytes / 1048576);

for (const folder of [claudeFolder, gitRuns]) mkdirSync(folder, { recursive: true });
writeFileSync(join(claudeFolder, "CLAUDE.md"), "The crew's own instructions.\n");
const git = (folder: string, ...args: string[]): string => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" }).trim();
for (const [key, value] of [["user.name", "Nora"], ["user.email", "user@example.com"], ["trace2.eventTarget", gitRuns]] as const) execFileSync("git", ["config", "--global", key, value]);

/** A project's folder with a repository of one commit, and git in it. */
export function projectFolder(root: string): (...args: string[]) => string {
  const folder = join(workspace, root);
  mkdirSync(folder, { recursive: true });
  git(folder, "init", "--quiet", "-b", "main");
  writeFileSync(join(folder, "README.md"), `# ${basename(root)}\n`);
  git(folder, "add", "-A");
  git(folder, "commit", "--quiet", "-m", "Start");
  return (...args) => git(folder, ...args);
}

// `pomade-git` where Crew looks for it: the specs' stand-in, or the built one `CREW_E2E_POMADE_GIT` names.
// The engine takes ELECTRON_RUN_AS_NODE out of its process, and without it Electron comes up as an app here, which macOS ends with a crash report.
const pomade = join(home, "pomade");
mkdirSync(join(pomade, "bin"), { recursive: true });
writeFileSync(join(pomade, "bin/pomade-git"), `#!/bin/sh\nexec env ELECTRON_RUN_AS_NODE=1 "${process.execPath}" "${process.env.CREW_TRIP_POMADE_GIT ?? ""}" "$@"\n`, { mode: 0o755 });
Object.assign(process.env, { POMADE_HOME: pomade, POMADE_USER_DATA: join(home, "pomade-data") });

export const api = await startStubApi(() => true);
const models = join(home, "models.json");
writeFileSync(models, JSON.stringify([{ value: "claude-opus-4-8", displayName: "Opus" }, { value: "claude-haiku-4-5", displayName: "Haiku" }]));
const standIn = writeMockClaudeClient(process.env.HOME ?? home, { turns: { baseUrl: api.url, credential: "subscription", client }, listModelsFile: models });
// It lists the models on the Node that wrote it, which here is Electron and needs to be told to be Node.
writeFileSync(standIn, readFileSync(standIn, "utf8").replace(`exec '${process.execPath}'`, `exec env ELECTRON_RUN_AS_NODE=1 '${process.execPath}'`));
process.env.INFINITARY_CLAUDE_CLI = standIn;
seedClaudeFolderLogin(claudeFolder, { email: "user@example.com", plan: "max", accountUuid: "11111111-1111-4111-8111-111111111111" });

/** `spends`: the tokens the answer counts as, where what it costs matters. */
export type Answer = { role: string; say?: string; call?: { name: string; args: unknown }; spends?: number };

/** In each of the names nameOfTheMac.cjs gives this Mac. */
const NAME_OF_THE_MAC = /marzipan/i;
/** Who sent Claude the Mac's name, with the words around it. */
const named = new Set<string>();

/** Answers every request to Anthropic's API by the script; an answer that is still to come keeps its turn at work. */
export function answerBy(script: (request: StubRequest) => Answer | Promise<Answer>): void {
  api.answer(async (request, res) => {
    // Only counts tokens, and so names no most of an answer.
    if (!("max_tokens" in request.body)) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ input_tokens: Math.ceil(request.raw.length / 4) }));
      return;
    }
    const answer = await script(request);
    const at = request.raw.search(NAME_OF_THE_MAC);
    if (at >= 0) named.add(`${answer.role}: ${request.raw.slice(Math.max(0, at - 60), at + 60)}`);
    appendFileSync(trace, `${JSON.stringify({ role: answer.role, last: request.body.messages?.at(-1), answer: answer.call ?? answer.say })}\n`);
    if (!answer.call && answer.spends === undefined) return answerText(request, res, answer.say ?? "Noted.");
    beginAnthropicStream(res, 42, request.n);
    if (!answer.call) {
      writeAnthropicText(res, 0, answer.say ?? "Noted.");
      return finishAnthropicStream(res, "end_turn", answer.spends ?? 0);
    }
    writeAnthropicToolUse(res, 0, { id: `toolu_trip_${request.n}`, name: answer.call.name, args: answer.call.args });
    finishAnthropicStream(res, "tool_use", 9);
  });
}

/** What the agents were last told and did, for a trip that fails: their tools' results and the stand-in's answers. */
function lastSteps(): void {
  const steps = existsSync(trace) ? readFileSync(trace, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { role: string; last: unknown; answer: unknown }) : [];
  const short = (value: unknown): string => JSON.stringify(value).slice(0, 600);
  for (const { role, last, answer } of steps.slice(-8)) say(`   ${role} was told ${short(last)}\n            and did ${short(answer)}`);
}

/** Looks until it holds, for so many seconds of the Mac's own clock. */
export async function until(what: string, seconds: number, look: () => Promise<boolean> | boolean): Promise<boolean> {
  let held = await look();
  for (let left = seconds * 5; !held && left > 0; left--) {
    await wait(200);
    held = await look();
  }
  expect(what, held);
  if (!held) {
    lastSteps();
    for (const engine of running.values()) for (const card of await cardsOf(engine)) say(`   on the desk: ${JSON.stringify(card).slice(0, 600)}`);
  }
  return held;
}

export async function cardsOf(engine: Engine): Promise<Card[]> {
  const list = (await engine.ask("inf:cards:list", [])) as Card[] | { cards: Card[] };
  return Array.isArray(list) ? list : list.cards;
}
/** The card the Owner can answer that has such a button. A card is in the list before its crewmate has reported. */
export async function readyCard(engine: Engine, button: RegExp): Promise<{ card: Card; action: string } | undefined> {
  for (const card of await cardsOf(engine)) {
    const action = card.actions?.find(({ id, label }) => button.test(`${id} ${label}`));
    if (action && onStage(card) && card.status === "ready") return { card, action: action.id };
  }
  return undefined;
}

export type TripProject = GroupProject & { groupId: string };
/** Pomade's list, and what makes a project there. */
export const projects: TripProject[] = [];
const host = {
  project: {
    create({ name, groupId, folder }: ProjectCreateParams) {
      const [root, wantsGit] = "new" in folder ? [folder.new, folder.git] : [folder.existing, folder.git];
      if (wantsGit) projectFolder(root);
      else mkdirSync(join(workspace, root), { recursive: true });
      const project = { id: `p-${name}`, name, root, groupId: groupId ?? "" };
      projects.push(project);
      return Promise.resolve({ project });
    },
  },
} as unknown as { project: Pick<HostClient["project"], "create"> };

export const running = new Map<string, Engine>();

export const engineCode = async (): Promise<EngineCode> => (await import(pathToFileURL(join(built, "entry.mjs")).href)) as EngineCode;

/** Starts Crew's engines for these groups, each with its projects of `projects`, and lets all that waits go on. */
export async function startEngines(groups: readonly string[], textsOf: (group: string) => EngineTexts, crew: Pick<EnginesOptions, "agent" | "specialists" | "account" | "news" | "runbooks" | "folders" | "mergeAlone" | "passedOf"> = {}) {
  const { startEngine } = await engineCode();
  say(`the engine's code is loaded; ${megabytes(process.memoryUsage().rss)} MB`);
  const list = (): GroupList => ({ groups: groups.map((id) => ({ id, name: id, projects: projects.filter(({ groupId }) => groupId === id).map(({ id: projectId, name, root }) => ({ id: projectId, name, root })) })), ungrouped: [] });
  const engines = enginesOf({
    workspace,
    version: "0.0.1",
    load: () =>
      Promise.resolve(async (start) => {
        const engine = await startEngine(start);
        const group = groups.find((each) => start.dataDir.includes(`/${each}/`)) ?? "";
        running.set(group, engine);
        say(`${group} has started; ${megabytes(process.memoryUsage().rss)} MB in all`);
        return engine;
      }),
    textsOf,
    ...crew,
    pomadeRun: () => "run-1",
    projects: { git: gitOf(), host: () => host, list: () => Promise.resolve(list()), follow: () => engines.follow(list().groups) },
    say,
  });
  await engines.follow(list().groups);
  for (const state of engines.states()) if (state.status === "failed") throw new Error(`${state.name} did not start: ${state.reason}`);
  engines.goOn();
  return engines;
}

export type Repo = { id: string; name: string; path: string; kind: string; delivery: string };
export const reposOf = async (group: string): Promise<Repo[]> => ((await running.get(group)?.ask("inf:repos:list", [])) as Repo[]).filter(({ kind }) => kind !== "personal");

export type Tried = { how: string; host: string; from: string[] };
const watched = (): Tried[] => {
  const file = process.env.CREW_TRIP_NETWORK ?? "";
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Tried) : [];
};
/** What the engine and its Node programs listened at, or started. */
export const seen = (how: "listen" | "program"): string[] => [...new Set(watched().flatMap((each) => (each.how === how ? [each.host] : [])))];
/** Each connection beyond this Mac that was tried: by the engine and its Node programs, and by git. */
export function connectionsTried(): Tried[] {
  const own = watched().filter(({ how }) => how !== "listen" && how !== "program");
  const byGit = readdirSync(gitRuns).flatMap((name) =>
    readFileSync(join(gitRuns, name), "utf8")
      .split("\n")
      .filter((line) => line.includes('"child_start"'))
      .map((line) => (JSON.parse(line) as { argv?: string[] }).argv ?? [])
      .filter((argv) => argv.some((word) => /^remote-(https?|ftps?)$|(^|\/)ssh$/.test(word)))
      .map((argv) => ({ how: "git", host: argv.find((word) => /:\/\/|@/.test(word)) ?? argv.join(" "), from: [] })),
  );
  return [...own, ...byGit];
}

export async function finish(): Promise<never> {
  expect(`nothing sent to Claude has the Mac's name${[...named].map((each) => `\n   ${each}`).join("")}`, NAME_OF_THE_MAC.test(hostname()) && named.size === 0);
  await api.close();
  say(`the box: ${home}`);
  process.exit(failures.length === 0 ? 0 : 1);
}
