// Crew as processes: a copy of the built app folder outside the repo (as an installed one, with no
// `node_modules` above it), its backend and its `pomade-crew-card` command, against pomade-kit's fake host
// on a socket. Everything is in a temp folder, which `dispose()` removes with the processes.

import { type ChildProcess, spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "@playwright/test";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { type FakeSocket, serveFakeHost } from "pomade-kit/fake-host/node";

import manifest from "../../app/manifest.json" with { type: "json" };

const DIST = fileURLToPath(new URL("../../dist", import.meta.url));

const PROJECTS = [
  { id: "quizlab", name: "QuizLab", root: "Projects/quizlab" },
  { id: "bakery", name: "Bakery", root: "Projects/bakery" },
];

/** The agent every world starts with, in the project `quizlab`. */
export const AGENT = { tabId: "tab-1", projectId: "quizlab", agentId: "claude", sessionId: "5f0c-session", title: "Quiz timer" };

/** `fake.callApi`'s options for a call as Crew's own screen makes it; with none, Pomade is the caller. */
export const AS_CREW = { from: manifest.id };

export type Finished = { exitCode: number | null; stdout: string; stderr: string };

export type CrewWorld = {
  /** The Pomade that runs now. */
  readonly fake: FakeHost;
  tmp: string;
  /** `<workspace>/Apps/pomade-crew/cards`. */
  cards: string;
  /** The app's machine-local state. */
  state: string;
  startBackend(): Promise<void>;
  stopBackend(): Promise<void>;
  /** Pomade goes away and comes back with its tabs as they were and no notices: in the run `startId` names. */
  restartPomade(startId: string): Promise<void>;
  /** Runs `pomade-crew-card` in the agent's terminal, or with another environment. */
  card(args: string[], env?: Record<string, string | undefined>): Promise<Finished>;
  dispose(): Promise<void>;
};

const ended = (child: ChildProcess): Promise<number | null> =>
  child.exitCode !== null || child.signalCode !== null ? Promise.resolve(child.exitCode) : new Promise((done) => child.once("close", done));

export async function createCrewWorld(): Promise<CrewWorld> {
  // macOS caps a socket's path at 103 bytes, and its own temp folder takes half of them.
  const tmp = await realpath(await mkdtemp("/tmp/crew-e2e-"));
  const app = join(tmp, "app");
  const workspace = join(tmp, "ws");
  await cp(DIST, app, { recursive: true });
  await mkdir(workspace);
  await mkdir(join(tmp, "home"));
  const startPomade = async (startId: string): Promise<{ fake: FakeHost; pomade: FakeSocket }> => {
    const fake = createFakeHost({
      manifest,
      startId,
      workspaceRoot: workspace,
      projects: PROJECTS,
      files: { "Projects/quizlab/notes.md": "" },
      agentTabs: [{ ...AGENT, cwd: join(workspace, "Projects/quizlab") }],
      sessions: [{ agentId: AGENT.agentId, sessionId: AGENT.sessionId, cwd: "Projects/quizlab" }],
    });
    const pomade = await serveFakeHost(fake, { userData: join(tmp, "ud") });
    fake.ready();
    return { fake, pomade };
  };
  let { fake, pomade } = await startPomade("run-1");
  const base = { PATH: process.env.PATH ?? "", HOME: join(tmp, "home"), POMADE_HOME: join(tmp, "home") };
  let backend: ChildProcess | undefined;
  let said = "";
  /** The backend says it is connected once more than it had. */
  const connects = (times: number): Promise<void> => expect.poll(() => said.split("connected to Pomade").length - 1, { message: "the backend serves its API" }).toBeGreaterThanOrEqual(times);

  const world: CrewWorld = {
    get fake() {
      return fake;
    },
    tmp,
    cards: join(workspace, "Apps/pomade-crew/cards"),
    state: pomade.appState,
    async startBackend() {
      backend = spawn(process.execPath, [join(app, manifest.backend.entry)], { env: { ...base, ...pomade.env() }, stdio: ["ignore", "pipe", "inherit"] });
      said = "";
      backend.stdout?.on("data", (chunk: Buffer) => (said += chunk.toString()));
      await connects(1);
    },
    async restartPomade(startId) {
      const times = said.split("connected to Pomade").length;
      await pomade.close();
      ({ fake, pomade } = await startPomade(startId));
      await connects(times);
    },
    async stopBackend() {
      if (!backend) return;
      const child = backend;
      backend = undefined;
      child.kill("SIGTERM");
      const forced = setTimeout(() => child.kill("SIGKILL"), 5000);
      await ended(child);
      clearTimeout(forced);
    },
    async card(args, env = {}) {
      const child = spawn(process.execPath, [join(app, manifest.commands[0]?.entry ?? ""), ...args], {
        cwd: tmp,
        env: { ...base, ...pomade.env("command"), POMADE_TAB_ID: AGENT.tabId, POMADE_PROJECT_ID: AGENT.projectId, ...env },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const out = { stdout: "", stderr: "" };
      child.stdout.on("data", (chunk: Buffer) => (out.stdout += chunk.toString()));
      child.stderr.on("data", (chunk: Buffer) => (out.stderr += chunk.toString()));
      return { exitCode: await ended(child), ...out };
    },
    async dispose() {
      await world.stopBackend();
      await pomade.close();
      await rm(tmp, { recursive: true, force: true });
    },
  };
  return world;
}
