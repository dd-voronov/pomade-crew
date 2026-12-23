// The round trip itself, in the box: three groups' engines side by side from the built files, the first of which is
// asked for a change by the Owner and lands it. Talks to the engine as Crew's backend does, through its contract.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { seedClaudeFolderLogin, writeMockClaudeClient } from "../../../engine/tests/e2e/mockClaudeClient.ts";
import { answerText, beginAnthropicStream, finishAnthropicStream, startStubApi, writeAnthropicToolUse } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { type Card, onStage } from "../../../engine/src/shared/cards.ts";
import { groupDirections } from "../../../src/backend/engine/directions.ts";
import { engineLanding } from "../../../src/backend/engine/landing.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import type { Engine, EngineCode, EngineLimit, EngineModels, EngineRoom } from "../../../src/engine/contract.ts";
import { ASKED, crewScript, LINE } from "./script.ts";

const [built = "", client = ""] = process.argv.slice(2);
const home = process.env.HOME ?? "";
const workspace = join(home, "workspace");
const project = join(workspace, "Projects/QuizLab");
const claudeFolder = join(workspace, "Agents/Crew-agent");
const trace = join(home, "../trace.jsonl");

const since = Date.now();
const say = (words: string): void => console.log(`${((Date.now() - since) / 1000).toFixed(1)} s  ${words}`);
const failures: string[] = [];
const expect = (what: string, held: boolean): void => {
  say(`${held ? "ok    " : "FAILED"}  ${what}`);
  if (!held) failures.push(what);
};
const megabytes = (bytes: number): number => Math.round(bytes / 1048576);

for (const folder of [project, claudeFolder]) mkdirSync(folder, { recursive: true });
writeFileSync(join(claudeFolder, "CLAUDE.md"), "The crew's own instructions.\n");
writeFileSync(join(workspace, "CLAUDE.md"), "The workspace's instructions.\n@more.md\n");
writeFileSync(join(workspace, "more.md"), "What the workspace's instructions import.\n");
const git = (...args: string[]): string => execFileSync("git", ["-C", project, ...args], { encoding: "utf8" }).trim();
execFileSync("git", ["config", "--global", "user.name", "Nora"]);
execFileSync("git", ["config", "--global", "user.email", "user@example.com"]);
git("init", "--quiet", "-b", "main");
writeFileSync(join(project, "README.md"), "# QuizLab\n");
writeFileSync(join(project, "CLAUDE.md"), "The project's instructions.\n");
git("add", "-A");
git("commit", "--quiet", "-m", "Start");
// `pomade-git` where Crew looks for it: the specs' stand-in, or the built one `CREW_E2E_POMADE_GIT` names.
// The engine takes ELECTRON_RUN_AS_NODE out of its process, and without it Electron comes up as an app here, which macOS ends with a crash report.
const pomade = join(home, "pomade");
mkdirSync(join(pomade, "bin"), { recursive: true });
writeFileSync(join(pomade, "bin/pomade-git"), `#!/bin/sh\nexec env ELECTRON_RUN_AS_NODE=1 "${process.execPath}" "${process.env.CREW_TRIP_POMADE_GIT ?? ""}" "$@"\n`, { mode: 0o755 });
Object.assign(process.env, { POMADE_HOME: pomade, POMADE_USER_DATA: join(home, "pomade-data") });

const api = await startStubApi(() => true);
const models = join(home, "models.json");
writeFileSync(models, JSON.stringify([{ value: "claude-opus-4-8", displayName: "Opus" }, { value: "claude-haiku-4-5", displayName: "Haiku" }]));
const standIn = writeMockClaudeClient(home, { turns: { baseUrl: api.url, credential: "subscription", client }, listModelsFile: models });
// It lists the models on the Node that wrote it, which here is Electron and needs to be told to be Node.
writeFileSync(standIn, readFileSync(standIn, "utf8").replace(`exec '${process.execPath}'`, `exec env ELECTRON_RUN_AS_NODE=1 '${process.execPath}'`));
process.env.INFINITARY_CLAUDE_CLI = standIn;
seedClaudeFolderLogin(claudeFolder, { email: "user@example.com", plan: "max", accountUuid: "11111111-1111-4111-8111-111111111111" });
const DIRECTION = "Keep every question short.";
/** Who was given the direction with a request. */
const directed = new Set<string>();
const answerOf = crewScript();
/** Which group's document reached whom, and at which wording. */
const told = new Set<string>();
const documentOf = (group: string, wording: string): string => `The ${wording} document of ${group}.`;
let wording = "first";
/** Who read which instructions, and on which models each worked. */
const INSTRUCTIONS = ["The crew's own instructions.", "The workspace's instructions.", "What the workspace's instructions import.", "The project's instructions."];
const read = new Set<string>();
const ranOn = new Set<string>();
api.answer((request, res) => {
  const answer = answerOf(request);
  for (const about of ["first", "second"]) if (JSON.stringify(request.body.messages ?? "").includes(documentOf("g-one", about))) told.add(`${answer.role}: ${about}`);
  for (const text of INSTRUCTIONS) if (JSON.stringify(request.body).includes(text)) read.add(`${answer.role}: ${text}`);
  ranOn.add(`${answer.role}: ${String((request.body as { model?: unknown }).model)}`);
  if (JSON.stringify(request.body).includes(DIRECTION)) directed.add(answer.role);
  appendFileSync(trace, `${JSON.stringify({ role: answer.role, last: request.body.messages?.at(-1), answer: answer.call ?? answer.say })}\n`);
  if (!answer.call) return answerText(request, res, answer.say ?? "Noted.");
  beginAnthropicStream(res, 42, request.n);
  writeAnthropicToolUse(res, 0, { id: `toolu_trip_${request.n}`, name: answer.call.name, args: answer.call.args });
  finishAnthropicStream(res, "tool_use", 9);
});

const { startEngine, openLogin } = (await import(pathToFileURL(join(built, "entry.mjs")).href)) as EngineCode;
say(`the engine's code is loaded; ${megabytes(process.memoryUsage().rss)} MB`);
const login = openLogin({ claudeFolder, dataDir: join(workspace, "Apps/pomade-crew/engine/.login") });
expect("Claude Code says who is signed in to the crew's folder", (await login.read())?.email === "user@example.com");
const engines: Engine[] = [];
const instructions = crewInstructions({ workspace, agentFolder: claudeFolder, say, home }).forFolder;
// Crew's choice: a crewmate's model is used up at first, and nothing stands in for it.
const opus = { model: "opus", effort: "medium" };
let room: EngineRoom = { used: [{ model: "opus", resetsAt: Date.now() + 3_600_000 }] };
const roomHeard: (() => void)[] = [];
const choice: EngineModels = {
  table: () => ({ levels: { low: opus, medium: opus, high: opus, premium: opus }, firstmate: { model: "haiku", effort: "low" }, fallback: { low: [], medium: [], high: [], premium: [] } }),
  room: () => Promise.resolve(room),
  onChange: (hear) => void roomHeard.push(hear),
};
const limits: EngineLimit[] = [];
for (const group of ["g-one", "g-two", "g-three"]) {
  const at = Date.now();
  const folder = join(workspace, "Apps/pomade-crew/groups", group);
  mkdirSync(folder, { recursive: true });
  if (group === "g-one") writeFileSync(join(folder, "DIRECTIONS.md"), `- ${DIRECTION}\n`);
  const directions = groupDirections({ workspace, group: () => ({ id: group, name: group, projects: [] }), say });
  const dataDir = join(workspace, "Apps/pomade-crew/engine", group);
  const tell = (words: string): void => say(`${group}: ${words}`);
  engines.push(await startEngine({ directions, instructions, models: choice, account: { heard: (limit) => void limits.push(limit) }, texts: { firstmate: () => ({ group_document: documentOf(group, wording) }), crewmate: () => documentOf(group, wording) }, dataDir, claudeFolder, version: "0.0.1", landing: engineLanding({ state: join(dataDir, "landings"), say: tell }), say: tell }));
  say(`${group} started in ${((Date.now() - at) / 1000).toFixed(2)} s; ${megabytes(process.memoryUsage().rss)} MB in all`);
}
const [one, two, three] = engines as [Engine, Engine, Engine];
expect("the account has a model", one.facts().models > 0);

const cardsOf = async (engine: Engine): Promise<Card[]> => {
  const list = (await engine.ask("inf:cards:list", [])) as Card[] | { cards: Card[] };
  return Array.isArray(list) ? list : list.cards;
};
const { repo } = (await one.ask("inf:repos:setup", [{ kind: "adopt", path: project }])) as { repo: { id: string } };
await one.ask("inf:repos:configure", [repo.id, { delivery: "local-only", rigor: "standard" }]);
await one.ask("inf:converse", [ASKED]);
say("the Owner asked for a line in the README");
/** What the crewmate was last told and did, for a trip that fails: its tools' results and the stand-in's answers. */
const lastSteps = (): void => {
  const steps = existsSync(trace) ? readFileSync(trace, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { role: string; last: unknown; answer: unknown }) : [];
  const short = (value: unknown): string => JSON.stringify(value).slice(0, 600);
  for (const { role, last, answer } of steps.slice(-5)) say(`   ${role} was told ${short(last)}\n            and did ${short(answer)}`);
};
const until = async (what: string, seconds: number, look: () => Promise<boolean> | boolean): Promise<boolean> => {
  const end = Date.now() + seconds * 1000;
  let held = await look();
  while (!held && Date.now() < end) {
    await wait(200);
    held = await look();
  }
  expect(what, held);
  if (!held) {
    lastSteps();
    for (const card of await cardsOf(one)) say(`   on the desk: ${JSON.stringify(card).slice(0, 600)}`);
  }
  return held;
};
// A card is in the list before its crewmate has reported; the Owner sees and answers it from then on (`onStage`).
let merge: Card | undefined;
await until("a card says that the task waits for its model", 25, async () => (await cardsOf(one)).some(({ id }) => id.startsWith("card-spent-start")));
expect("its crewmate waits while the model is used up", ![...ranOn].some((each) => each.startsWith("crewmate")));
room = { used: [] };
for (const hear of roomHeard) hear();
const mergeOf = ({ actions = [] }: Card) => actions.find((action) => /merge/i.test(`${action.id} ${action.label}`));
// The engine starts work that found room again in its look at the queue, once a minute.
await until("the crewmate's merge card is up and can be answered, once there is room", 90, async () => (merge = (await cardsOf(one)).find((card) => onStage(card) && card.status === "ready" && mergeOf(card))) !== undefined);
if (merge) {
  const button = mergeOf(merge);
  const answer = await one.ask("inf:cards:act", [merge.id, button?.id, "chrome"]);
  say(`the Owner pressed "${button?.label ?? button?.id}": ${JSON.stringify(answer)}`);
  // One wait too long is enough to know: what comes after it is not waited for.
  if (await until("main has the line, once", 25, () => git("show", "main:README.md") === `# QuizLab\n${LINE}`)) await until("the task is closed", 10, () => one.facts().openTasks === 0);
  expect("it landed as one commit of Crew's", git("rev-list", "--count", "main") === "2" && git("for-each-ref", "refs/pomade-crew/landed").split("\n").length === 1);
  await until("the crewmate's branch is gone", 10, () => git("for-each-ref", "--format=%(refname:short)", "refs/heads") === "main");
}
expect("the first mate and the crewmate were given their group's document", told.has("first mate: first") && told.has("crewmate: first"));
expect(`the crewmate read all instructions, imports too: ${[...read].join(" ")}`, INSTRUCTIONS.every((text) => read.has(`crewmate: ${text}`)));
wording = "second";
await one.ask("inf:converse", ["Thank you."]);
await until("the first mate is given the document's new words", 25, () => told.has("first mate: second"));
// A first mate's first turn may come before the account's own list of models is read, and runs on the engine's list.
expect(`each works on the model of Crew's table: ${[...ranOn].join(", ")}`, ranOn.has("first mate: claude-haiku-4-5") && ranOn.has("crewmate: claude-opus-4-8"));
expect(`the direction in the group's file reached the first mate and its crewmate; it reached: ${[...directed].join(", ")}`, ["first mate", "crewmate"].every((role) => directed.has(role)));
expect("the other groups have no task and no card", [two, three].every((each) => each.facts().openTasks + each.facts().openCards === 0));
say(`${api.requests.length} requests answered; ${megabytes(process.memoryUsage().rss)} MB in all`);
const programs = execFileSync("ps", ["-axo", "ppid=,rss=,command="], { encoding: "utf8" }).split("\n").map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter((found) => found?.[1] === String(process.pid));
for (const found of programs) say(`   beside it: ${megabytes(Number(found?.[2]) * 1024)} MB  ${found?.[3]?.slice(0, 120)}`);

const signedOut: EngineLimit = { kind: "cut-off", about: "signed_out", refused: true, whole: { accountId: "acct_crew", cutOff: { class: "signed_out" } } };
one.account?.hear(signedOut);
await until("an engine told of a lost login serves no model", 10, () => one.facts().models === 0);
await one.account?.loginReplaced();
await until("and serves them again after a sign-in", 25, () => one.facts().models > 0);
say(`${limits.length} words on the account's limits were heard`);

for (const engine of engines) await engine.stop();
say("all three are stopped");
expect("the agent's folder and its instructions are still there", readFileSync(join(claudeFolder, "CLAUDE.md"), "utf8").includes("own instructions"));
expect("nothing was made in the person's own Claude folder", !existsSync(join(home, ".claude", "projects")));
await api.close();
const tried = existsSync(process.env.CREW_TRIP_NETWORK ?? "") ? readFileSync(process.env.CREW_TRIP_NETWORK ?? "", "utf8").trim().split("\n") : [];
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `; ${tried.length} were:\n${[...new Set(tried)].join("\n")}` : ""}`, tried.length === 0);
say(`the box: ${realpathSync(home)}`);
process.exit(failures.length === 0 ? 0 : 1);
