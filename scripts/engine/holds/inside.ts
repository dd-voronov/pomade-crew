// The script of `npm run engine:holds`, in the box. One group with one project; its Group Leader starts as many
// crewmates as the Owner asks for, and each one's turn runs a command that lasts.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { type FakeSocket, serveFakeHost } from "pomade-kit/fake-host/node";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { answerText, beginAnthropicStream, finishAnthropicStream, writeAnthropicToolUse } from "../../../engine/tests/helpers/anthropicDialect.ts";
import type { EngineStates } from "../../../src/engine/api.ts";
import { Backend, type Process, processes } from "../parts/backend.ts";
import { expect, failures, holdsWithin, say } from "../parts/report.ts";
import { signIn, standInClaude } from "../parts/standIn.ts";

const [box = "", client = "", crewmates = ""] = process.argv.slice(2);
const home = process.env.HOME ?? "";
const GROUP = { id: "g-quiz", name: "Quiz" };
/** Longer than any case, so that a turn ends only because it was ended. */
const LASTS_SECONDS = 611;
/** Longer than the engine's own minute, after which it looks for work to wake. */
const STILL_MS = 75_000;

const until = async (what: string, seconds: number, look: () => Promise<boolean> | boolean): Promise<boolean> => {
  const held = await holdsWithin(seconds, look);
  expect(what, held);
  return held;
};

execFileSync("git", ["config", "--global", "user.name", "Nora"]);
execFileSync("git", ["config", "--global", "user.email", "user@example.com"]);
const { api, program: standIn } = await standInClaude(home, client);

const MOST_CREWMATES = Math.max(...crewmates.split(",").map(Number));
/** What the crewmates do when asked: run the long command, or end their turn. */
let crewmatesWork = true;
/** How many the Group Leader has still to start. */
let toStart = 0;
let started = 0;
/** Requests by who sent them. */
const asked = { crewmate: 0, groupLeader: 0 };
api.answer((request, res) => {
  const { tools = [], messages = [] } = request.body;
  const names = tools.map(({ name }) => name);
  const call = (name: string, args: unknown): void => {
    beginAnthropicStream(res, 42, request.n);
    writeAnthropicToolUse(res, 0, { id: `toolu_holds_${request.n}`, name, args });
    finishAnthropicStream(res, "tool_use", 9);
  };
  const start = names.find((name) => name.endsWith("spawn_crewmate"));
  if (start) {
    asked.groupLeader++;
    if (toStart === 0) return answerText(request, res, "Noted.");
    toStart--;
    started++;
    const said = JSON.stringify(messages);
    const ask = [...said.matchAll(/([0-9a-f]{8}),\\"20/g)].at(-1)?.[1];
    return call(start, { title: `Count shelf ${started}`, short_title: `Shelf ${started}`, goal: `Count shelf ${started}.`, user_words: "Count the shelves.", documents: [], repo_id: /([0-9a-f]{8}),QuizLab/.exec(said)?.[1], ...(ask ? { ask_id: ask } : {}), shape: { kind: "implement" } });
  }
  if (!names.includes("Bash")) return answerText(request, res, "implement");
  asked.crewmate++;
  if (crewmatesWork) return call("Bash", { command: `sleep ${LASTS_SECONDS}`, description: "Count the shelf", timeout: 600_000 });
  return answerText(request, res, "Done for now.");
});

const claudes = (): Process[] => processes().filter(({ command }) => command.startsWith(client) || command.includes(standIn));
const commands = (): Process[] => processes().filter(({ command }) => command === `sleep ${LASTS_SECONDS}`);
/** The backend's own, by the folder it runs from. */
const helpers = (): Process[] => processes().filter(({ command }) => command.includes(join(box, "app")));

/** A workspace with its Pomade, and Crew's backend in it. */
class World {
  fake!: FakeHost;
  private socket!: FakeSocket;
  private backend: Backend | undefined;
  /** What the backend said that was started last. */
  private said = (): string => "";
  private readonly workspace: string;
  constructor(readonly name: string) {
    this.workspace = join(home, name);
    const project = join(this.workspace, "Projects/QuizLab");
    const agent = join(this.workspace, "Agents/Crew-agent");
    for (const folder of [project, agent, join(this.workspace, "Apps/pomade-crew")]) mkdirSync(folder, { recursive: true });
    writeFileSync(join(this.workspace, "Apps/pomade-crew/settings.json"), JSON.stringify({ sessions: "own", crewmates: MOST_CREWMATES }));
    signIn(agent);
    writeFileSync(join(project, "README.md"), "# QuizLab\n");
    for (const args of [["init", "--quiet", "-b", "main"], ["add", "-A"], ["commit", "--quiet", "-m", "Start"]]) execFileSync("git", ["-C", project, ...args]);
  }

  async pomade(startId: string): Promise<void> {
    await (this.socket as FakeSocket | undefined)?.close();
    this.fake = createFakeHost({ manifest: manifest as never, startId, workspaceRoot: this.workspace, projects: [{ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", group: GROUP.id }], groups: [GROUP] });
    this.socket = await serveFakeHost(this.fake, { userData: join(box, "ud") });
    this.fake.ready();
  }

  async start(): Promise<void> {
    this.backend = new Backend([join(box, "app/backend/main.mjs")], { ...this.socket.env("backend"), INFINITARY_CLAUDE_CLI: standIn, POMADE_HOME: join(home, "pomade"), POMADE_USER_DATA: join(box, "ud") });
    const { backend } = this;
    this.said = () => backend.log;
    await until("the engine runs", 60, async () => (await this.state()).status === "running");
  }

  get log(): string {
    return this.said();
  }

  private call(method: string, params: unknown = null): Promise<unknown> {
    return this.fake.callApi(method, params as never, { from: manifest.id } as never);
  }
  engine(what: "pause" | "stop" | "continue", params: object = {}): Promise<unknown> {
    return this.call(`engine.${what}`, params);
  }
  async state(): Promise<Partial<Extract<EngineStates["engines"][number], { status: "running" }>>> {
    try {
      const [engine] = ((await this.call("engine.state")) as EngineStates).engines;
      return engine?.status === "running" ? engine : {};
    } catch {
      return {}; // Not connected yet.
    }
  }

  /** What the Owner does in the engine's own words. */
  ask<T>(request: string, ...args: unknown[]): Promise<T> {
    if (!this.backend) throw new Error("no backend runs");
    return this.backend.ask<T>({ request, args });
  }

  /** Has the Group Leader start `count` crewmates, and waits until each runs its command. */
  async work(count: number): Promise<void> {
    const { repo } = await this.ask<{ repo: { id: string } }>("inf:repos:setup", { kind: "adopt", path: join(this.workspace, "Projects/QuizLab") });
    await this.ask("inf:repos:configure", repo.id, { delivery: "local-only", rigor: "standard" });
    toStart = count;
    started = 0;
    await this.ask("inf:converse", "Count the shelves of QuizLab.");
    if (!(await until(`${count} crewmates are in mid-turn`, 120, () => commands().length === count))) say(this.log.slice(-3000));
  }

  /** Ends the backend by `signal`; gives how long it took, and whether it left by itself. */
  async end(signal: NodeJS.Signals): Promise<{ took: number; byItself: boolean }> {
    const { backend } = this;
    if (!backend) return { took: 0, byItself: true };
    this.backend = undefined;
    return backend.end(signal);
  }

  async close(): Promise<void> {
    await this.end("SIGKILL");
    await this.socket.close();
  }
}

const NOT_GONE = (): string => [...claudes(), ...commands()].map(({ pid, command }) => `${pid} ${command.slice(0, 100)}`).join("; ");

async function killedInMidTurn(): Promise<void> {
  say("— killed in the middle of a turn");
  const world = new World("killed");
  await world.pomade("run-1");
  await world.start();
  await world.work(1);
  await until("Pomade is told of one crewmate in mid-turn, and keeps the Mac awake", 5, () => world.fake.workingAgents.length === 1 && world.fake.powerHold !== null);
  say(`   ${JSON.stringify(world.fake.workingAgents)}, "${world.fake.powerHold}"`);

  await world.end("SIGKILL");
  await until("Pomade holds the Mac no longer", 5, () => world.fake.powerHold === null && world.fake.workingAgents.length === 0);
  await wait(1500);
  say(`   1.5 s after the kill: ${claudes().length} claude, ${commands().length} commands, ${helpers().length} helpers of the backend's`);
  const left = new Set([...claudes(), ...commands()].map(({ pid }) => pid));

  await world.pomade("run-2");
  Object.assign(asked, { crewmate: 0, groupLeader: 0 });
  await world.start();
  // By process id: the engine that starts has a `claude` of its own list the models.
  expect("what the killed backend left is ended at the next start", left.size > 0 && !processes().some(({ pid }) => left.has(pid)));
  await wait(STILL_MS);
  expect(`Pomade was closed: nothing moved in ${STILL_MS / 1000} s (${JSON.stringify(asked)})`, asked.crewmate + asked.groupLeader === 0 && claudes().length === 0);
  const waiting = (await world.state()).waiting ?? [];
  say(`   waits: ${JSON.stringify(waiting)}`);
  const lane = waiting.find((each) => each.lane !== "firstmate")?.lane ?? "";
  expect("the crewmate is named as waiting", lane !== "");
  await world.engine("continue");
  if (!(await until("Continue all sets it going", 30, () => commands().length === 1))) say(`   ${JSON.stringify(asked)} ${JSON.stringify(await world.state())}\n${world.log.slice(-4000)}`);

  say("— Pause and Stop");
  const params = { groupId: GROUP.id, lane };
  const heldAs = async () => (await world.state()).waiting?.find((each) => each.lane === lane);
  await world.engine("pause", params);
  await wait(3000);
  expect("a paused crewmate's present step goes on", commands().length === 1 && (await heldAs())?.ending === true);
  const at = Date.now();
  await world.engine("stop", params);
  if (await until("Stop ends the turn, its command and its claude", 10, () => commands().length === 0 && (world.fake.workingAgents.length === 0))) say(`   in ${Date.now() - at} ms; ${claudes().length} claude left`);
  const before = asked.crewmate;
  await wait(5000);
  const held = await heldAs();
  expect(`it stays still: ${JSON.stringify(held)}`, asked.crewmate === before && held?.held === "stopped" && held.ending === undefined);
  await until("the Mac may sleep", 5, () => world.fake.powerHold === null);
  crewmatesWork = false;
  await world.engine("continue", params);
  await until("its own Continue sets it going", 30, () => asked.crewmate > before);
  await until("its turn ends", 30, () => world.fake.workingAgents.length === 0);

  say("— killed while only Crew restarts");
  crewmatesWork = true;
  await world.ask("inf:task:steer", lane, "Count it again.");
  await until("it is in mid-turn", 30, () => commands().length === 1);
  await world.end("SIGKILL");
  Object.assign(asked, { crewmate: 0, groupLeader: 0 });
  await world.start();
  // The engine tries a cut turn again 90 s after its last attempt, at its next look, one a minute.
  const again = Date.now();
  if (await until("the same run of Pomade: it goes on by itself", 170, () => asked.crewmate > 0 && commands().length === 1)) say(`   after ${Math.round((Date.now() - again) / 1000)} s`);
  if (failures.length > 0) say(world.log.slice(-3000));
  await world.end("SIGTERM");
  await world.close();
}

/** With `deaf`, no `claude` answers any more, so each must be ended by force. */
async function stopTime(count: number, deaf = false): Promise<string> {
  const named = `${count} in mid-turn${deaf ? " that do not answer" : ""}`;
  say(`— an orderly end with ${named}`);
  const world = new World(`stop-${count}${deaf ? "-deaf" : ""}`);
  await world.pomade("run-1");
  await world.start();
  await world.work(count);
  await until(`${count} are told to Pomade`, 5, () => world.fake.workingAgents.filter(({ label }) => label === "crewmate").length === count);
  const running = claudes().length;
  if (deaf) for (const { pid } of claudes()) process.kill(pid, "SIGSTOP");
  const { took, byItself } = await world.end("SIGTERM");
  const left = [claudes().length, commands().length, helpers().length];
  expect(`it ended in ${took} ms, with ${running} claude before and ${left[0]} claude, ${left[1]} commands, ${left[2]} helpers after`, byItself && took < 9500 && left[0] === 0 && left[1] === 0);
  if (NOT_GONE()) say(`   ${NOT_GONE()}`);
  say(world.log.split("\n").slice(-6).join("\n"));
  await world.close();
  for (const { pid } of [...claudes(), ...commands()]) process.kill(pid, "SIGKILL");
  return `${named}: ${took} ms`;
}

try {
  await killedInMidTurn();
  const times: string[] = [];
  for (const count of crewmates.split(",").map(Number)) times.push(await stopTime(count));
  times.push(await stopTime(4, true));
  say(`stop times: ${times.join("; ")}`);
} catch (error) {
  failures.push(String(error));
  console.error(error);
} finally {
  for (const { pid } of [...claudes(), ...commands(), ...helpers()]) if (pid !== process.pid) process.kill(pid, "SIGKILL");
}
await api.close();
for (const each of failures) say(`FAILED: ${each}`);
process.exit(failures.length === 0 ? 0 : 1);
