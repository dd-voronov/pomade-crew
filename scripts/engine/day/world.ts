// Where the scripted day happens: two groups with five projects in a workspace of the box, Pomade as the kit's fake host,
// a GitHub and an Anthropic of this Mac, and Crew's built backend, which can be killed and started again. Its clocks go
// forward only when nobody works, a minute at a time, so a wait of the engine's costs a moment and a used-up minute shows.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { type FakeSocket, serveFakeHost } from "pomade-kit/fake-host/node";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { GITHUB_STUB_KEY, startGitHubStub } from "../../../engine/tests/e2e/githubStub.ts";
import { noteButtonOf } from "../../../src/cards/answerButtons.ts";
import type { AnswerAnswer, CardList, CardRow, ReadAnswer } from "../../../src/cards/api.ts";
import type { EngineStates } from "../../../src/engine/api.ts";
import { setRunsBrowsers } from "../../../src/backend/engine/readOnlyFolders.ts";
import { gitOf } from "../../../src/backend/git.ts";
import { setAccess } from "../../../src/backend/projectAccess.ts";
import { Backend, processes } from "../parts/backend.ts";
import { expect, say } from "../parts/report.ts";
import { signIn, standInClaude } from "../parts/standIn.ts";

export const [box = "", client = "", preloads = ""] = process.argv.slice(2);
export const home = process.env.HOME ?? "";
export const workspace = join(home, "workspace");
export const GROUPS = [{ id: "g-apps", name: "Apps" }, { id: "g-home", name: "Home" }] as const;
export type GroupId = (typeof GROUPS)[number]["id"];
export const PROJECTS = [
  { id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", group: "g-apps" },
  { id: "p-bakery", name: "Bakery", root: "Projects/Bakery", group: "g-apps" },
  { id: "p-shelf", name: "Shelf", root: "Projects/Shelf", group: "g-apps" },
  { id: "p-garden", name: "Garden", root: "Projects/Garden", group: "g-home" },
  { id: "p-notes", name: "Notes", root: "Projects/Notes", group: "g-home" },
] as const;
export type ProjectName = (typeof PROJECTS)[number]["name"];
export const folderOf = (name: ProjectName): string => join(workspace, "Projects", name);
/** Where Bakery lives: GitHub's own repository, a folder of this Mac. */
export const bakeryOnGitHub = join(home, "github/nora/bakery.git");
const BAKERY = "https://github.com/nora/bakery.git";

export const git = (folder: string, ...args: string[]): string => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
/** Empty when git says no. */
export const gitOr = (folder: string, ...args: string[]): string => {
  try {
    return git(folder, ...args);
  } catch {
    return "";
  }
};

function repository(name: ProjectName, files: Record<string, string>): void {
  const folder = folderOf(name);
  for (const [path, text] of Object.entries({ "README.md": `# ${name}\n`, ...files })) {
    mkdirSync(join(folder, path, ".."), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  git(folder, "init", "--quiet", "-b", "main");
  git(folder, "add", "-A");
  git(folder, "commit", "--quiet", "-m", "Start");
}

for (const [key, value] of [["user.name", "Nora"], ["user.email", "user@example.com"], [`url.${bakeryOnGitHub}.insteadOf`, BAKERY]] as const) execFileSync("git", ["config", "--global", key, value]);
for (const folder of [join(workspace, "Agents/Crew-agent"), join(workspace, "Apps/pomade-crew"), folderOf("Notes"), join(home, "bin"), join(home, "github")]) mkdirSync(folder, { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), '{"sessions":"own"}');
signIn(join(workspace, "Agents/Crew-agent"));
repository("QuizLab", { "greeting.md": "Hello\n", ".gitignore": "private/\n" });
mkdirSync(join(folderOf("QuizLab"), "private"));
export const PRIVATE_TEXT = "What we pay the printer: 40 a month, and 55 from March on.\nNora signs for it, and the second key is with Tom.\nNobody outside the shop knows of either.\n";
writeFileSync(join(folderOf("QuizLab"), "private/plan.md"), PRIVATE_TEXT);
repository("Shelf", {});
repository("Garden", {});
repository("Bakery", {});
// Crew's folder in a project hides itself from git.
mkdirSync(join(folderOf("Bakery"), ".crew"));
writeFileSync(join(folderOf("Bakery"), ".crew/.gitignore"), "*\n");
writeFileSync(join(folderOf("Bakery"), ".crew/settings.json"), '{ "delivery": "direct-pr" }\n');
execFileSync("git", ["clone", "--quiet", "--bare", folderOf("Bakery"), bakeryOnGitHub]);
git(folderOf("Bakery"), "remote", "add", "origin", BAKERY);
git(folderOf("Bakery"), "fetch", "--quiet", "origin");
writeFileSync(join(folderOf("Notes"), "README.md"), "# Notes\n");
{
  const project = (name: ProjectName) => PROJECTS.find((each) => each.name === name) ?? PROJECTS[0];
  await setAccess({ workspace, git: gitOf() }, project("Notes"), "open");
  await setAccess({ workspace, git: gitOf() }, project("Shelf"), "read-only");
  // The box is a sandbox itself, and macOS sets none inside it: without this choice no command of the group would run.
  for (const each of PROJECTS) if (each.group === "g-apps") setRunsBrowsers(workspace, each, true);
}

// GitHub, and its own command, which says who is signed in.
export const github = await startGitHubStub();
github.setProjects([{ fullName: "nora/bakery" }]);
github.headOf((branch) => git(bakeryOnGitHub, "rev-parse", `refs/heads/${branch}`));
github.onPutIn((sha) => void git(bakeryOnGitHub, "update-ref", "refs/heads/main", sha));
github.onBranchDelete((branch) => void git(bakeryOnGitHub, "update-ref", "-d", `refs/heads/${branch}`));
writeFileSync(join(home, "bin/gh"), `#!/bin/sh\n[ "$1 $2" = "auth token" ] && echo ${GITHUB_STUB_KEY}\n`, { mode: 0o755 });
mkdirSync(join(home, "pomade/bin"), { recursive: true });
// The engine takes ELECTRON_RUN_AS_NODE out of its process, and without it Electron comes up as an app.
writeFileSync(join(home, "pomade/bin/pomade-git"), `#!/bin/sh\nexec env ELECTRON_RUN_AS_NODE=1 "${process.execPath}" "${process.env.CREW_TRIP_POMADE_GIT ?? ""}" "$@"\n`, { mode: 0o755 });
// A login shell puts the system's folders first, where a real `gh` may be.
writeFileSync(join(home, ".zshrc"), `export PATH="${join(home, "bin")}:$PATH"\n`);

export const { api, program: standIn } = await standInClaude(home, client);

/** Pomade, which goes on while Crew's backend is killed. */
export const pomade: FakeHost = createFakeHost({ manifest: manifest as never, startId: "run-1", workspaceRoot: workspace, projects: PROJECTS.map((each) => ({ ...each })), groups: GROUPS.map((each) => ({ ...each })) });
mkdirSync(join(box, "ud"), { recursive: true });
const socket: FakeSocket = await serveFakeHost(pomade, { userData: join(box, "ud") });
pomade.ready();

/** One of Crew's methods, as its screens call it. */
export const call = async <T>(method: string, params: unknown = null): Promise<T> => (await pomade.callApi(method, params as never, { from: manifest.id } as never)) as T;

let backend: Backend | undefined;
/** Minutes that passed for the engine beyond those of this Mac. */
let ahead = 0;
export const now = (): number => Date.now() + ahead * 60_000;
export const logOf = (): string => backend?.log ?? "";
const logs: string[] = [];
/** What every backend of the day said. */
export const wholeLog = (): string => [...logs, logOf()].join("\n— killed —\n");

/** Work that is asked for before an engine has its group's projects would be of none. */
const knowProjects = async (): Promise<boolean> =>
  (await Promise.all(GROUPS.map(async ({ id }) => (await ask<{ kind: string }[]>(id, "inf:repos:list")).filter(({ kind }) => kind !== "personal").length === PROJECTS.filter(({ group }) => group === id).length))).every(Boolean);

export async function start(): Promise<void> {
  backend = new Backend([...preloads.split(",").flatMap((each) => ["--require", each]), join(box, "app/backend/main.mjs")], {
    ...socket.env("backend"),
    PATH: `${join(home, "bin")}:${process.env.PATH ?? ""}`,
    SHELL: "/bin/zsh",
    INFINITARY_CLAUDE_CLI: standIn,
    POMADE_HOME: join(home, "pomade"),
    POMADE_USER_DATA: join(box, "ud"),
    CREW_CLOCK_AHEAD: String(ahead * 60_000),
    CREW_DAY_GITHUB: github.url,
  });
  const own = backend;
  for (let left = 600; left > 0; left--) {
    if (own.ended) throw new Error(`the backend ended:\n${own.log.slice(-3000)}`);
    const states = await call<EngineStates>("engine.state").catch(() => undefined);
    if (states?.engines.length === GROUPS.length && states.engines.every(({ status }) => status === "running") && (await knowProjects())) return;
    await wait(100);
  }
  throw new Error(`the engines did not start:\n${own.log.slice(-3000)}`);
}

/** Every process of Crew's ends at once. Those that left the backend's tree are known by where they run from. */
export async function crash(): Promise<void> {
  const ended = await backend?.crash();
  const left = processes().filter(({ pid, command }) => pid !== process.pid && (command.startsWith(client) || command.includes(standIn) || command.includes(join(box, "app/"))));
  for (const { pid } of left) process.kill(pid, "SIGKILL");
  logs.push(logOf());
  say(`— killed: ${ended ?? 0} processes, and ${left.length} that stood apart`);
}
export async function stop(): Promise<void> {
  await backend?.end("SIGTERM");
  logs.push(logOf());
  backend = undefined;
}
export async function close(): Promise<void> {
  if (backend && !backend.ended) await backend.crash();
  await socket.close();
  await github.close();
  await api.close();
}

/** What the engine of a group answers to one of its own requests. */
export function ask<T>(group: GroupId, request: string, ...args: unknown[]): Promise<T> {
  if (!backend) throw new Error("no backend runs");
  return backend.ask<T>({ group, request, args });
}
/** Lets so many minutes pass for the engines. */
export async function pass(minutes: number): Promise<void> {
  ahead += minutes;
  await backend?.ask({ pass: minutes * 60_000 });
}

/** Nobody asks the model, and Pomade is told of nobody in mid-turn. */
const isQuiet = (): boolean => api.openRequests() === 0 && pomade.workingAgents.length === 0;
/** How long nothing may move before a minute passes. */
const STILL_MS = 1200;
/** Looks until it holds. While nobody works, minutes pass, `minutes` of them at most. Gives how many did. */
export async function until(what: string, look: () => Promise<boolean> | boolean, minutes = 20): Promise<number> {
  // Where hours are to pass, they do in larger steps.
  const step = minutes > 60 ? 10 : 1;
  let passed = 0;
  let still = Date.now();
  let asked = api.requests.length;
  const end = Date.now() + 180_000;
  for (;;) {
    if (await look()) {
      say(`   ${what}${passed > 0 ? `, after ${passed} minutes of the engine's clock` : ""}`);
      return passed;
    }
    if (!isQuiet() || api.requests.length !== asked) {
      asked = api.requests.length;
      still = Date.now();
    }
    if (Date.now() - still > STILL_MS) {
      if (passed >= minutes || Date.now() > end) break;
      await pass(step);
      passed += step;
      still = Date.now() - STILL_MS / 2;
    }
    if (Date.now() > end) break;
    await wait(50);
  }
  expect(`${what} (${passed} minutes passed)`, false);
  throw new Error(what);
}

export type OpenCard = Extract<CardRow, { status: "ok" }>;
export async function cardsIn(group: GroupId, state: "open" | "answered" | "withdrawn" = "open"): Promise<OpenCard[]> {
  const { cards } = await call<CardList>("cards.list", { groupId: group, state });
  return cards.filter((each): each is OpenCard => each.status === "ok");
}
/** The open card with this title that has such a button. */
export async function buttonOf(group: GroupId, title: string, button: RegExp): Promise<{ card: OpenCard; button: string } | undefined> {
  for (const card of await cardsIn(group)) {
    if (!card.title.includes(title)) continue;
    const read = await call<ReadAnswer>("cards.read", { groupId: group, cardId: card.cardId });
    const saved = read.status === "ok" ? read.saved : undefined;
    const note = saved && noteButtonOf(saved.card);
    const found = [...(saved?.card.actions ?? []), ...(note ? [note] : [])].find(({ id, label }) => button.test(`${id} ${label}`));
    if (found) return { card, button: found.id };
  }
  return undefined;
}
/** The Owner presses. Gives the card as it was. */
export async function press(group: GroupId, title: string, button: RegExp, words?: string): Promise<OpenCard> {
  const found = await buttonOf(group, title, button);
  if (!found) throw new Error(`no card “${title}” has the button ${button.source}`);
  const answer = await call<AnswerAnswer>("cards.answer", { groupId: group, cardId: found.card.cardId, revision: found.card.revision, button: found.button, ...(words === undefined ? {} : { words }) });
  if (answer.status !== "answered") throw new Error(`the press on “${title}” was not taken: ${JSON.stringify(answer)}`);
  return found.card;
}
export const readLog = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
