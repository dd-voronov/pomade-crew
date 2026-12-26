// Crew as processes: a copy of the built app folder outside the repo (as an installed one, with no
// `node_modules` above it), its backend and its commands, against pomade-kit's fake host
// on a socket. Everything is in a temp folder, which `dispose()` removes with the processes.

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "@playwright/test";
import { createFakeHost, type FakeHost, type FakeHostOptions } from "pomade-kit/fake-host";
import { type FakeSocket, serveFakeHost } from "pomade-kit/fake-host/node";
import { type AgentTabInfo, isGitBranchOutput, type RosterAgent } from "pomade-kit/protocol";

import manifest from "../../app/manifest.json" with { type: "json" };
import { createStandInGitHub, gitHubAddress, type StandInGitHub, type StandInRepository } from "./github";
import { type ProjectCalls, withProjectFolders } from "./projectFolders";

const DIST = fileURLToPath(new URL("../../dist", import.meta.url));

/** The `pomade-git` a world's Crew runs: the stand-in, or a built one of Pomade's that `CREW_E2E_POMADE_GIT` names. */
const POMADE_GIT = process.env.CREW_E2E_POMADE_GIT ?? fileURLToPath(new URL("pomade-git.mjs", import.meta.url));

const PROJECTS = [
  { id: "quizlab", name: "QuizLab", root: "Projects/quizlab" },
  { id: "bakery", name: "Bakery", root: "Projects/bakery" },
];

/** The agent every world starts with, in the project `quizlab`. */
export const AGENT = { tabId: "tab-1", projectId: "quizlab", agentId: "claude", sessionId: "5f0c-session", title: "Quiz timer" };

/** The session of a crewmate, which a resume finds. */
export const CREWMATE_SESSION = "c-1";
/** That of a second one. */
export const SECOND_SESSION = "c-2";

/** The session of the group's first mate. */
export const FIRST_MATE_SESSION = "m-1";

/** The project `quizlab` on the stand-in GitHub. */
export const GITHUB_PROJECT = "nora/quizlab";

/** `fake.callApi`'s options for a call as Crew's own screen makes it; with none, Pomade is the caller. */
export const AS_CREW = { from: manifest.id };

export type Finished = { exitCode: number | null; stdout: string; stderr: string };

type GitOp = "worktree" | "merge" | "remove";

export type CrewWorld = {
  /** The Pomade that runs now. */
  readonly fake: FakeHost;
  tmp: string;
  workspace: string;
  /** `<workspace>/Apps/pomade-crew/cards`. */
  cards: string;
  /** `<workspace>/Apps/pomade-crew/tasks`. */
  tasks: string;
  /** The app's machine-local state. */
  state: string;
  /** The project `quizlab`'s folder, a git repository. */
  repo: string;
  git(...args: string[]): Promise<string>;
  /**
   * Puts `quizlab` on the stand-in GitHub as `nora/quizlab` with its main pushed, and has it deliver through pull
   * requests. Called before the backend starts, which finds `gh` on its `PATH`.
   */
  onGitHub(repository?: Partial<StandInRepository>): Promise<StandInGitHub>;
  startBackend(): Promise<void>;
  /** What the backend that runs has said since its start. */
  log(): string;
  stopBackend(): Promise<void>;
  /**
   * Pomade goes away and comes back with no notices: in the run `startId` names, with the first agent's tab alone, or
   * with every tab it had, each waiting to come back.
   */
  restartPomade(startId: string, restored?: { tabs: true }): Promise<void>;
  /** The next time Crew has `pomade-git` do this, its backend is killed once that is done and before it hears so. */
  killBackendAt(op: GitOp): Promise<void>;
  /** What Crew asks Pomade for with `project.create`. */
  projectCalls: ProjectCalls;
  /** The backend ends by itself, well. */
  backendEnds(): Promise<void>;
  /** Kills the backend where it is. */
  killBackend(): Promise<void>;
  /** An agent of another app's works in the project's own folder, or no longer does. */
  agentInProject(works: boolean): Promise<void>;
  /** Runs `pomade-crew-card` in the agent's terminal, or with another environment. */
  card(args: string[], env?: Record<string, string | undefined>): Promise<Finished>;
  /** Runs `pomade-crew` the same way. */
  crew(args: string[], env?: Record<string, string | undefined>): Promise<Finished>;
  /** Runs `pomade-crew-task` in the terminal of a crewmate, the tab `tabId`. */
  task(args: string[], tabId: string): Promise<Finished>;
  /** Runs `pomade-crew-fold` in the tab `tabId`, as the hook of its agent does, which gives it `input`. */
  fold(moment: string, tabId: string, input: object): Promise<Finished>;
  dispose(): Promise<void>;
};

const ended = (child: ChildProcess): Promise<number | null> =>
  child.exitCode !== null || child.signalCode !== null ? Promise.resolve(child.exitCode) : new Promise((done) => child.once("close", done));

const run = (command: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> =>
  new Promise((done, failed) => {
    execFile(command, args, { env }, (error, stdout, stderr) => (error ? failed(new Error(stderr || error.message)) : done(stdout.trimEnd())));
  });

/**
 * `pomade-git` as Crew finds it: it runs the real or the stand-in one, leaves the output in `asked/` and
 * answers once the world has taken it from there. The fake Pomade knows only the folders it is told of, so
 * the world tells it of a new worktree before Crew opens a tab there.
 */
const wrapperOf = (asked: string): string => `#!${process.execPath}
const { spawnSync } = require("node:child_process");
const { existsSync, renameSync, writeFileSync } = require("node:fs");
const ran = spawnSync(process.execPath, [${JSON.stringify(POMADE_GIT)}, ...process.argv.slice(2)], { encoding: "utf8" });
const file = ${JSON.stringify(`${asked}/`)} + process.pid;
writeFileSync(file + ".tmp", ran.stdout);
renameSync(file + ".tmp", file + ".json");
const wait = () => {
  if (existsSync(file + ".json")) return setTimeout(wait, 10);
  process.stderr.write(ran.stderr);
  process.stdout.write(ran.stdout);
  process.exitCode = ran.status;
};
wait();
`;

export type CrewWorldOptions = {
  roster?: RosterAgent[];
  /** Other apps that run; without them a call to one is `app-absent`. */
  apps?: FakeHostOptions["apps"];
  /** Crew's state in Pomade, as its settings saved it. */
  saved?: FakeHostOptions["state"];
  /** The group both projects are in; without it they are in none. */
  group?: { id: string; name: string };
  /** The project `bakery` is a git repository too. */
  bakery?: boolean;
  /** Crew was never used in the workspace: it has no folder there, and the crew starts in its own sessions. */
  unused?: boolean;
};

export async function createCrewWorld({ roster, apps, saved, group, bakery, unused }: CrewWorldOptions = {}): Promise<CrewWorld> {
  // macOS caps a socket's path at 103 bytes, and its own temp folder takes half of them.
  const tmp = await realpath(await mkdtemp("/tmp/crew-e2e-"));
  const app = join(tmp, "app");
  const workspace = join(tmp, "ws");
  await cp(DIST, app, { recursive: true });
  const repo = join(workspace, "Projects/quizlab");
  await mkdir(repo, { recursive: true });
  if (!unused) await mkdir(join(workspace, "Apps/pomade-crew/cards"), { recursive: true });
  const base = { PATH: process.env.PATH ?? "", HOME: join(tmp, "home"), POMADE_HOME: join(tmp, "home") };
  const git = (...args: string[]): Promise<string> => run("git", ["-C", repo, ...args], base);
  await mkdir(join(tmp, "home/bin"), { recursive: true });
  await git("init", "-q", "-b", "main");
  // For the merges of `pomade-git` too.
  await git("config", "user.name", "Nora");
  await git("config", "user.email", "nora@example.com");
  await writeFile(join(repo, ".gitignore"), "/private/\n");
  await git("add", ".");
  await git("commit", "-qm", "chore: start the quiz");
  if (bakery) await run("git", ["clone", "-q", repo, join(workspace, "Projects/bakery")], base);
  const asked = join(tmp, "asked");
  await mkdir(asked);
  await writeFile(join(tmp, "home/bin/pomade-git"), wrapperOf(asked), { mode: 0o755 });
  const projectCalls: ProjectCalls = { asked: 0 };
  let backend: ChildProcess | undefined;
  const startPomade = async (startId: string, before: AgentTabInfo[] = []): Promise<{ fake: FakeHost; pomade: FakeSocket }> => {
    // The stand-in counts its own tabs from 1 in every run, so a restored one gets an id no new tab takes.
    const crewmates = before.filter(({ tabId }) => tabId !== AGENT.tabId);
    const fake = createFakeHost({
      manifest,
      startId,
      workspaceRoot: workspace,
      projects: group ? PROJECTS.map((project) => ({ ...project, group: group.id })) : PROJECTS,
      ...(group ? { groups: [group] } : {}),
      files: { "Projects/quizlab/notes.md": "", ...(bakery ? { "Projects/bakery/notes.md": "" } : {}), ...(group ? { [`Apps/pomade-crew/groups/${group.id}/GROUP.md`]: "" } : {}), ...Object.fromEntries(crewmates.map(({ cwd }) => [`${relative(workspace, cwd ?? "")}/.git`, ""])) },
      // A link leaves Crew's own tab in front.
      webLinksOpenIn: "default-browser",
      agentTabs: [{ ...AGENT, cwd: join(workspace, "Projects/quizlab") }, ...crewmates.map((tab) => ({ ...tab, tabId: `${startId}-${tab.tabId}`, waitingToComeBack: true, openedByApp: true }))],
      sessions: [{ agentId: AGENT.agentId, sessionId: AGENT.sessionId, cwd: "Projects/quizlab" }, { agentId: AGENT.agentId, sessionId: CREWMATE_SESSION }, { agentId: AGENT.agentId, sessionId: SECOND_SESSION }, { agentId: AGENT.agentId, sessionId: FIRST_MATE_SESSION }],
      ...(roster ? { roster } : {}),
      ...(apps ? { apps } : {}),
      ...(saved ? { state: saved } : {}),
    });
    withProjectFolders(fake, workspace, projectCalls, () => backend?.kill("SIGKILL"));
    const pomade = await serveFakeHost(fake, { userData: join(tmp, "ud") });
    fake.ready();
    return { fake, pomade };
  };
  let { fake, pomade } = await startPomade("run-1");
  let killAt: GitOp | undefined;
  let wrong: Error | undefined;
  const takeAsked = async (): Promise<void> => {
    for (const name of (await readdir(asked)).filter((each) => each.endsWith(".json"))) {
      const output: unknown = JSON.parse(await readFile(join(asked, name), "utf8"));
      if (!isGitBranchOutput(output)) throw new Error(`pomade-git's output is not the kit's: ${JSON.stringify(output)}`);
      const [result] = output.results;
      if (output.op === killAt) {
        killAt = undefined;
        backend?.kill("SIGKILL");
      } else if (output.op === "worktree" && result?.worktree) {
        fake.writeFile(`${relative(workspace, result.worktree)}/.git`, "");
      }
      await rm(join(asked, name));
    }
  };
  let taking = Promise.resolve();
  const taker = setInterval(() => {
    taking = taking.then(takeAsked).catch((error: unknown) => {
      wrong ??= error instanceof Error ? error : new Error(String(error));
    });
  }, 20);
  let said = "";
  /** The backend says it is connected once more than it had. */
  const connects = (times: number): Promise<void> => expect.poll(() => said.split("connected to Pomade").length - 1, { message: "the backend serves its API" }).toBeGreaterThanOrEqual(times);

  const command = async (name: string, args: string[], env: Record<string, string | undefined>, input?: string): Promise<Finished> => {
    const entry = manifest.commands.find((each) => each.name === name)?.entry ?? "";
    const child = spawn(process.execPath, [join(app, entry), ...args], {
      cwd: tmp,
      env: { ...base, ...pomade.env("command"), POMADE_TAB_ID: AGENT.tabId, POMADE_PROJECT_ID: AGENT.projectId, ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdin.end(input);
    const out = { stdout: "", stderr: "" };
    child.stdout.on("data", (chunk: Buffer) => (out.stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (out.stderr += chunk.toString()));
    return { exitCode: await ended(child), ...out };
  };

  const world: CrewWorld = {
    get fake() {
      return fake;
    },
    tmp,
    workspace,
    cards: join(workspace, "Apps/pomade-crew/cards"),
    tasks: join(workspace, "Apps/pomade-crew/tasks"),
    repo,
    git,
    state: pomade.appState,
    projectCalls,
    async onGitHub(repository = {}) {
      const hub = createStandInGitHub(join(tmp, "github"), repo);
      base.PATH = `${hub.bin}:${base.PATH}`;
      hub.addRepository(GITHUB_PROJECT, repository);
      await git("remote", "add", "origin", gitHubAddress(GITHUB_PROJECT));
      await git("push", "-q", "origin", "main");
      await mkdir(join(repo, ".crew"));
      await writeFile(join(repo, ".crew/.gitignore"), "*\n");
      await writeFile(join(repo, ".crew/settings.json"), '{ "delivery": "direct-pr" }\n');
      return hub;
    },
    log: () => said,
    async startBackend() {
      backend = spawn(process.execPath, [join(app, manifest.backend.entry)], { env: { ...base, ...pomade.env() }, stdio: ["ignore", "pipe", "inherit"] });
      said = "";
      backend.stdout?.on("data", (chunk: Buffer) => (said += chunk.toString()));
      await connects(1);
    },
    async restartPomade(startId, restored) {
      const times = said.split("connected to Pomade").length;
      const tabs = restored ? fake.agentTabs : [];
      await pomade.close();
      ({ fake, pomade } = await startPomade(startId, tabs));
      await connects(times);
    },
    killBackendAt: async (op) => {
      killAt = op;
      await expect.poll(() => backend?.signalCode, { message: "the backend is killed" }).toBe("SIGKILL");
      backend = undefined;
    },
    async backendEnds() {
      const child = backend;
      backend = undefined;
      if (child) expect(await ended(child)).toBe(0);
    },
    async killBackend() {
      const child = backend;
      backend = undefined;
      child?.kill("SIGKILL");
      if (child) await ended(child);
    },
    async agentInProject(works) {
      const file = join(tmp, "home/agent-at-work");
      await (works ? writeFile(file, "") : rm(file, { force: true }));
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
    card: (args, env = {}) => command("pomade-crew-card", args, env),
    crew: (args, env = {}) => command("pomade-crew", args, env),
    task: (args, tabId) => command("pomade-crew-task", args, { POMADE_TAB_ID: tabId }),
    fold: (moment, tabId, input) => command("pomade-crew-fold", [moment], { POMADE_TAB_ID: tabId, POMADE_PROJECT_ID: "__workspace__" }, JSON.stringify(input)),
    async dispose() {
      await world.stopBackend();
      clearInterval(taker);
      await taking;
      await pomade.close();
      await rm(tmp, { recursive: true, force: true });
      if (wrong) throw wrong;
    },
  };
  return world;
}
