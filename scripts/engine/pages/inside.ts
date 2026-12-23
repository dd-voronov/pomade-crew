// The script of `npm run engine:pages`, in the box. The first mate starts one crewmate, which works through STEPS in its
// shell; this script is the Owner and Pomade.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { crc32, deflateSync } from "node:zlib";

import { createFakeHost } from "pomade-kit/fake-host";
import { serveFakeHost } from "pomade-kit/fake-host/node";
import { connect } from "pomade-kit/sdk";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { seedClaudeFolderLogin, writeMockClaudeClient } from "../../../engine/tests/e2e/mockClaudeClient.ts";
import { answerText, beginAnthropicStream, finishAnthropicStream, startStubApi, writeAnthropicToolUse } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { taskOfKey } from "../../../src/engine/browserKeys.ts";
import type { EngineStates } from "../../../src/engine/api.ts";
import { pressPage } from "../../../src/ui/cards/taskPage.ts";

const [box = "", client = ""] = process.argv.slice(2);
const home = process.env.HOME ?? "";
const GROUP = { id: "g-quiz", name: "Quiz" };
const PAGE = "http://localhost:5173/";
const COPIES = `Apps/pomade-crew/engine/${GROUP.id}/.pomade/worktrees/tasks`;

const since = Date.now();
const say = (words: string): void => console.log(`${((Date.now() - since) / 1000).toFixed(1)} s  ${words}`);
const failures: string[] = [];
const expect = (what: string, held: boolean): void => {
  say(`${held ? "ok    " : "FAILED"}  ${what}`);
  if (!held) failures.push(what);
};
/** What the crewmate was told and did, for a look at a failure. */
const steps: string[] = [];
const until = async (what: string, seconds: number, look: () => Promise<boolean> | boolean): Promise<void> => {
  const end = Date.now() + seconds * 1000;
  let held = await look();
  while (!held && Date.now() < end) {
    await wait(100);
    held = await look();
  }
  expect(what, held);
  if (!held) throw new Error(`${what}\n${steps.slice(-6).join("\n")}`);
};

/** A picture of one color, in the size Pomade says its pictures have. */
function picture(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.alloc((width * 3 + 1) * height, 0))), chunk("IEND", Buffer.alloc(0))]);
}
const PICTURE = picture(1280, 800);

const workspace = join(home, "workspace");
const project = join(workspace, "Projects/QuizLab");
const agent = join(workspace, "Agents/Crew-agent");
for (const folder of [project, agent, join(workspace, "Apps/pomade-crew")]) mkdirSync(folder, { recursive: true });
execFileSync("git", ["config", "--global", "user.name", "Nora"]);
execFileSync("git", ["config", "--global", "user.email", "user@example.com"]);
writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), '{"sessions":"own"}');
seedClaudeFolderLogin(agent, { email: "user@example.com", plan: "max", accountUuid: "11111111-1111-4111-8111-111111111111" });
writeFileSync(join(project, "README.md"), "# QuizLab\n");
for (const args of [["init", "--quiet", "-b", "main"], ["add", "-A"], ["commit", "--quiet", "-m", "Start"]]) execFileSync("git", ["-C", project, ...args]);

const fake = createFakeHost({ manifest: manifest as never, startId: "run-1", workspaceRoot: workspace, projects: [{ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", group: GROUP.id }], groups: [GROUP] });
const socket = await serveFakeHost(fake, { userData: join(box, "ud") });
fake.ready();

const emit = (card: object): string => `cat > card.json <<'CARD'\n${JSON.stringify(card)}\nCARD\npomade-crew-card emit --input @card.json; rm -f card.json`;
const help = (id: string, after: string) => ({
  id,
  title: "Sign in to QuizLab to go on",
  body: "<p>QuizLab needs your account, so I stopped at its sign-in page.</p>",
  browser_handoff: { site: "localhost:5173", reason: "QuizLab needs your account", after },
  actions: [{ id: "leave", label: "Leave waiting" }, { id: "sign-in", label: "Open browser and sign in", default: true, effect: { kind: "open", target: "browser" } }],
});
const waits = (card: string): string => `pomade-crew-task report --text 'I stopped at the sign-in page.' --summary 'The quiz waits for your sign-in.' --waiting-on-captain-reason 'The sign-in' --waiting-on-captain-card-id ${card}`;
/** Each a command, made from all that was said so far; undefined ends the turn. */
const STEPS: ((said: string) => string | undefined)[] = [
  () => `pomade-crew-browser open ${PAGE}`,
  () => "pomade-crew-browser snapshot",
  (said) => `pomade-crew-browser click @${[...said.matchAll(/\[(g\d+:e\d+)\]/g)].map(([, ref]) => ref).at(0) ?? "none"}`,
  () => "pomade-crew-browser screenshot quiz",
  (said) => emit({ id: "quiz-page", title: "The quiz page works", body: `<p>The page opens and its link works.</p><img src="${/(\/[^\s"\\]+\/quiz\.png)/.exec(said)?.[1] ?? "none"}" alt="The quiz page after the click">` }),
  () => emit(help("sign-in-1", "check the score")),
  () => waits("sign-in-1"),
  () => undefined,
  () => "pomade-crew-browser snapshot",
  () => emit(help("sign-in-2", "check the list")),
  () => waits("sign-in-2"),
  () => undefined,
  () => "pomade-crew-browser snapshot",
  () => undefined,
];

const api = await startStubApi(() => true);
const models = join(home, "models.json");
writeFileSync(models, JSON.stringify([{ value: "claude-opus-4-8", displayName: "Opus" }, { value: "claude-haiku-4-5", displayName: "Haiku" }]));
const standIn = writeMockClaudeClient(home, { turns: { baseUrl: api.url, credential: "subscription", client }, listModelsFile: models });
writeFileSync(standIn, readFileSync(standIn, "utf8").replace(`exec '${process.execPath}'`, `exec env ELECTRON_RUN_AS_NODE=1 '${process.execPath}'`));

let started = false;
let step = 0;
let lastSaid = "";
api.answer((request, res) => {
  const { tools = [], messages = [] } = request.body;
  const names = tools.map(({ name }) => name);
  const said = JSON.stringify(messages);
  const call = (name: string, args: unknown): void => {
    beginAnthropicStream(res, 42, request.n);
    writeAnthropicToolUse(res, 0, { id: `toolu_pages_${request.n}`, name, args });
    finishAnthropicStream(res, "tool_use", 9);
  };
  const start = names.find((name) => name.endsWith("spawn_crewmate"));
  if (start) {
    if (started) return answerText(request, res, "Noted.");
    started = true;
    const ask = [...said.matchAll(/([0-9a-f]{8}),\\"20/g)].at(-1)?.[1];
    return call(start, { title: "Look at the quiz page", short_title: "Quiz page", goal: "Open the quiz page and check it.", user_words: "Check the quiz page.", repo_id: /([0-9a-f]{8}),QuizLab/.exec(said)?.[1], ...(ask ? { ask_id: ask } : {}), shape: { kind: "implement" } });
  }
  if (!names.includes("Bash")) return answerText(request, res, "implement");
  // The fake host has a disk of its own, which knows of no working copy, and names the pictures it took but writes no file.
  for (const copy of existsSync(join(workspace, COPIES)) ? readdirSync(join(workspace, COPIES)) : []) fake.writeFile(`${COPIES}/${copy}/README.md`, "");
  for (const path of fake.browsers.saved) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, PICTURE);
  }
  lastSaid = said;
  const command = STEPS[step++]?.(said);
  steps.push(`told ${said.slice(-1200)}\n  did ${command ?? "end its turn"}`);
  if (command === undefined) return answerText(request, res, "Done for now.");
  return call("Bash", { command, description: "A step of the page trial" });
});

let backend: ChildProcess;
let asks = 0;
let log = "";
async function startCrew(): Promise<void> {
  backend = spawn(process.execPath, [join(box, "app/backend/main.mjs")], {
    env: { ...process.env, ...socket.env("backend"), ELECTRON_RUN_AS_NODE: "1", INFINITARY_CLAUDE_CLI: standIn, POMADE_HOME: join(home, "pomade"), POMADE_USER_DATA: join(box, "ud") },
    stdio: ["ignore", "pipe", "inherit", "ipc"],
  });
  backend.stdout?.on("data", (text: Buffer) => (log += text.toString()));
  await until("the engine runs", 60, async () => {
    try {
      return ((await fake.callApi("engine.state", null as never, { from: manifest.id } as never)) as unknown as EngineStates).engines[0]?.status === "running";
    } catch {
      return false; // Not connected yet.
    }
  });
}
async function endCrew(signal: NodeJS.Signals): Promise<void> {
  const gone = new Promise((resolve) => backend.once("exit", resolve));
  backend.kill(signal);
  await gone;
}
function ask<T>(request: string, ...args: unknown[]): Promise<T> {
  const id = ++asks;
  const to = backend;
  return new Promise((resolve, reject) => {
    const hear = (message: { id: number; answer?: T; error?: string }): void => {
      if (message.id !== id) return;
      to.off("message", hear as never);
      if (message.error === undefined) resolve(message.answer as T);
      else reject(new Error(message.error));
    };
    to.on("message", hear as never);
    to.send({ id, request, args });
  });
}

type Card = { id: string; title: string; body?: string; bodyHtml?: string; status: string; attachment?: { kind: string; taskId: string; session: string; generation: number } };
const cards = async (): Promise<Card[]> => {
  const list = await ask<Card[] | { cards: Card[] }>("inf:cards:list");
  return Array.isArray(list) ? list : list.cards;
};
const page = () => fake.browsers.facts[0];
const hold = (): string | undefined => {
  const fact = page();
  return fact?.state === "open" ? fact.control : undefined;
};

/** The Owner takes the page from the card with this title's crewmate, as Crew's button does. */
async function takesPage(): Promise<string> {
  await until("a card asks for help, and the browser waits", 60, async () => hold() === "waiting" && (await cards()).some(({ attachment }) => attachment?.kind === "browser"));
  const card = (await cards()).find(({ attachment }) => attachment?.kind === "browser");
  const attachment = card?.attachment;
  if (!card || !attachment) throw new Error("no card asks for help");
  const frame = await connect({ transport: fake.createTransport() });
  if (frame.status !== "connected") throw new Error(frame.status);
  const { session, generation, taskId } = attachment;
  const pressed = await pressPage(frame.host, { page: { groupId: GROUP.id, task: taskId }, handle: { session, generation }, button: "take", act: () => ask("inf:cards:act", card.id, "sign-in", "chrome") });
  frame.host.close();
  expect("the Owner has the page", pressed.done === "shown" && hold() === "user");
  return page()?.key ?? "";
}

try {
  await startCrew();
  const { repo } = await ask<{ repo: { id: string } }>("inf:repos:setup", { kind: "adopt", path: project });
  await ask("inf:repos:configure", repo.id, { delivery: "local-only", rigor: "standard" });
  await ask("inf:converse", "Check the quiz page.");

  await until("the crewmate opened the page in Pomade", 120, () => page()?.state === "open");
  const task = taskOfKey(page()?.key ?? "")?.task ?? "";
  await until("the picture is on its card", 60, async () => (await cards()).some((card) => card.title === "The quiz page works" && JSON.stringify(card).includes(`${task}-`)));
  const shown = JSON.stringify((await cards()).find((card) => card.title === "The quiz page works"));
  const file = new RegExp(`${task}-[A-Za-z0-9-]+\\.png`).exec(shown)?.[0] ?? "";
  const kept = await ask<{ data: string }>("inf:cards:picture", file);
  expect("it is the picture Pomade took", Buffer.from(kept.data, "base64").equals(PICTURE));
  const fact = page();
  expect(`its click was done: ${fact?.site}, ${fact?.state === "open" ? fact.did ?? "" : ""}`, lastSaid.includes(`${PAGE}more`));

  const key = await takesPage();
  // A page is given back while its crewmate rests.
  await until("the crewmate's turn ended", 60, () => step === 8 && fake.workingAgents.length === 0);
  fake.browsers.returnControl(key);
  await until("it goes on, and asks once more", 60, () => step >= 10);
  expect("it was woken with what comes next", lastSaid.includes("check the score"));

  say("— the page is given back while Crew is away");
  await takesPage();
  await until("the crewmate's turn ended", 60, () => step === 12 && fake.workingAgents.length === 0);
  await endCrew("SIGTERM");
  fake.browsers.returnControl(key);
  await startCrew();
  await until("it goes on", 60, () => step === 14);
  expect("it was woken with what comes next", lastSaid.includes("check the list"));
  await wait(5000);
  expect("once", step === 14 && fake.browsers.wakes.length === 0);
  expect("no card asks for help any more", !(await cards()).some(({ attachment }) => attachment?.kind === "browser"));

  await ask("inf:task:abort", task);
  await until("the page closed with its task", 20, () => fake.browsers.facts.length === 0);
} catch (error) {
  if (failures.length === 0) failures.push(String(error));
  console.error(error);
  say(log.slice(-4000));
} finally {
  await endCrew("SIGTERM");
  await socket.close();
  await api.close();
}
for (const each of failures) say(`FAILED: ${each}`);
process.exit(failures.length === 0 ? 0 : 1);
