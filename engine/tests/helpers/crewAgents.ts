import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIONS, type ActionName } from "@shared/actions";
import { vi } from "vitest";
import { runTaskAxiCli } from "../../src/core/axi/cli";
import { type BridgeToolSpec, appToolAxi } from "../../src/core/axi/appToolCommands";
import { APP_TOOL_COMMANDS, isBridgedAppTool } from "../../src/core/axi/appToolRegistry";
import { withAppToolWords } from "../../src/core/axi/appToolWords";
import { browserAxi } from "../../src/core/axi/browserCommands";
import { offeredNames } from "../../src/core/leftOut";
import { IntegrationSettingsStore, IntegrationsService } from "../../src/core/integrations";
import { KnowledgeService } from "../../src/core/knowledge/knowledgeService";
import type { Scheduler } from "../../src/core/orchestrator/scheduler";
import { appReadList } from "../../src/core/pi/appReads";
import type { ModelRuntime } from "../../src/core/pi/types";
import { ShellPreferencesService } from "../../src/core/preferences/shellPreferences";
import { FIRSTMATE_GUIDES } from "../../src/core/prompts/firstmateGuides";
import type { SessionBinding, SessionSpec } from "../../src/core/session/session";
import type { BoundTool } from "../../src/core/session/tools";
import { InboxStore } from "../../src/core/storage/inboxStore";
import { SettingsStore } from "../../src/core/storage/settingsStore";
import type { HostProjects } from "../../src/core/workspace/hostProjects";
import type { RepoRegistry } from "../../src/core/workspace/repoRegistry";
import { seedProject } from "../../src/core/workspace/seedProject";
import {
  bundledRunbooks,
  fakeCrewmate,
  intentOf,
  type SetupExtras,
  setup as crewSetup,
} from "./crewHarness";
import { createTrackedAgent, fakeSession, seatFactory } from "./firstmateHarness";
import { toolsCrew } from "./firstmateTools";
import { scratchDir } from "./scratchDirs";

/** What one agent is given: every text it reads, by where it stands, and the names of what it can call. */
export type Served = { who: string; texts: Record<string, string>; tools: string[]; commands: string[] };

const toolText = ({ name, description, parameters }: BoundTool) =>
  `${name}\n${description}\n${JSON.stringify(parameters)}`;

const allFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? allFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );

/** Every word a crewmate's app commands answer `--help` with. */
async function commandHelp(tools: readonly BoundTool[]): Promise<string> {
  const specs = tools
    .filter(({ name }) => isBridgedAppTool(name))
    .map(({ name, description, parameters }) => ({ name, description, parameters })) as unknown as BridgeToolSpec[];
  let out = "";
  const before = process.exitCode;
  for (const { command, verbs } of APP_TOOL_COMMANDS)
    for (const { verb, tool } of verbs) {
      if (!specs.some(({ name }) => name === tool)) continue;
      const axi = appToolAxi(command, specs, "0.0.0", async () => {
        throw new Error("help asks nobody");
      });
      await runTaskAxiCli(axi, [verb, "--help", "--full"], { write: (chunk) => void (out += chunk) });
    }
  process.exitCode = before;
  return out;
}

/** The same of the command that a crewmate's pages are used with. */
async function browserHelp(): Promise<string> {
  let out = "";
  const before = process.exitCode;
  const axi = browserAxi("0.0.0", async () => {
    throw new Error("help asks nobody");
  });
  for (const words of [[], ...Object.keys(axi.commands).map((name) => [name])])
    await runTaskAxiCli(axi, [...words, "--help"], { write: (chunk) => void (out += chunk) });
  process.exitCode = before;
  return out;
}

/** The first mate as the core serves it, with every side of the host there that Crew has. */
export async function servedFirstmate(commands: boolean): Promise<Served> {
  const { paths, db, repos, supervisor, tasks } = toolsCrew();
  // Crew has the list of projects, so the first mate reads their files itself.
  vi.spyOn(repos, "hostProjects", "get").mockReturnValue({
    closed: () => undefined,
    words: { setup: "Propose a project.", fixed: "The list of projects is Pomade's." },
  } as unknown as HostProjects);
  const settings = new SettingsStore(db);
  settings.setFirstRun({ ...settings.getFirstRun(), greetingState: "stage" });
  const knowledge = new KnowledgeService({
    projects: { get: (id) => repos.get(id), list: () => repos.list() },
  });
  await knowledge.record(
    { kind: "crewmate", taskId: "t1", repoId: "" },
    {
      action: "publish",
      requestId: "home",
      kind: "concept",
      lane: "personal",
      title: "Where Nora lives",
      explanation: "Nora lives in Lisbon.",
    },
  );
  const session = fakeSession();
  const specs: SessionSpec[] = [];
  const agent = createTrackedAgent({
    paths,
    inbox: new InboxStore(db),
    settings,
    ...(commands ? { appToolCommands: () => true } : {}),
    modelRuntime: {} as ModelRuntime,
    availableModels: () => [{ provider: "fm-mock", id: "mock-1" }],
    quotaModels: () => undefined,
    quotaLine: () => "",
    repos,
    supervisor,
    tasks,
    knowledge,
    runbooks: bundledRunbooks(),
    scheduler: { list: () => [PUT_OFF], rules: () => [PUT_OFF] } as unknown as Scheduler,
    supervisionLog: () => [],
    flagMissedEscalation: ({ taskId }) => ({ status: "no-outcome", taskId }),
    flagDuplicate: (input) => supervisor.flagDuplicate(input),
    broadcastEvent: () => {},
    selfSourceDir: join(paths.userData, "self-source"),
    // What the core gives it all the same, and Crew leaves out.
    integrations: new IntegrationsService({
      bindings: [],
      store: new IntegrationSettingsStore(paths.integrationsDir),
    }),
    secretAsks: {
      ask: async (input) => ({ ask: input.id, state: "waiting" }),
      cancel: () => false,
    },
    sayOnCall: () => ({ text: "" }) as never,
    personalize: {
      preferences: new ShellPreferencesService(settings, () => {}),
      personal: () => ({ extensions: [] }),
      removePersonal: async () => ({ removed: false, committed: false }),
      uninstallPlugin: async () => ({ removed: false }),
      personalWorkspaceDir: join(paths.userData, "fleet", "personal"),
      gates: () => ({ knowledge: true }),
    },
    installPlugin: async () => "",
    seats: {
      pi: seatFactory("pi", async (spec) => {
        specs.push(spec);
        return session;
      }),
    },
  });
  void agent.converse({ text: "How is the import going?", projectFilter: "all" });
  await vi.waitFor(() => {
    if (session.prompts.length === 0) throw new Error("not asked yet");
  });
  const spec = specs[0] as SessionSpec;
  const texts: Record<string, string> = {
    prompt: spec.instructions.base,
    served: spec.instructions.served?.text ?? "",
    turn: session.prompts.join("\n"),
  };
  for (const tool of spec.tools) texts[`tool ${tool.name}`] = toolText(tool);
  withAppToolWords("tools", () => {
    for (const [name, guide] of Object.entries(FIRSTMATE_GUIDES)) texts[`guide ${name}`] = guide;
    texts.reads = appReadList();
    for (const name of offeredNames("actions", Object.keys(ACTIONS) as ActionName[])) {
      const action = ACTIONS[name];
      texts[`action ${name}`] = `${action.lineOn?.("darwin") ?? action.line}\n${JSON.stringify(action.value.toJSONSchema())}`;
    }
  });
  // The one tool that carries its commands names each by the tool behind it.
  const tools = commands ? (await servedFirstmate(false)).tools : spec.tools.map(({ name }) => name);
  return { who: `first mate with ${commands ? "commands" : "tools"}`, texts, tools, commands: [] };
}

/** The files of the built-in runbooks the host offers, as their readers open them. */
export function servedRunbooks(): Record<string, string> {
  const root = join(__dirname, "../../resources/runbooks");
  return Object.fromEntries(
    offeredNames("runbooks", readdirSync(root))
      .flatMap((name) => allFiles(join(root, name)))
      .filter((file) => /\.(md|json)$/.test(file) && !file.includes("generated"))
      .map((file) => [`runbook ${file.slice(root.length + 1)}`, readFileSync(file, "utf8")]),
  );
}

/** The rule a card's Not until makes, which the engine keeps for itself. */
export const PUT_OFF = {
  id: "put-off",
  spec: { kind: "every", minutes: 60 },
  prompt: "Bring the quiz card back.",
  nextFire: 1,
  createdAt: 1,
  state: "enabled",
  revision: 1,
};

export type CrewState = {
  name: string;
  shape?: Record<string, unknown>;
  delivery?: "local-only" | "direct-pr" | "queue-pr";
  /** Without a project of its own. */
  alone?: true;
  readOnly?: true;
  /** The project's folder has no git. */
  plain?: true;
  /** The reviewer of the task, not its builder. */
  reviewer?: true;
  commands?: boolean;
  extras?: Partial<SetupExtras>;
};

/** Pages that nobody opens here. */
const noPages = {
  forTask: () => ({}),
  fact: () => undefined,
  withCaptain: () => false,
};

const unreached = {
  list: async () => [],
  show: async () => ({ refused: true, text: "" }),
  call: async () => ({ text: "" }),
};

/** One crewmate, from its commission to its first turn. */
export async function servedCrewmate(state: CrewState): Promise<Served> {
  const builder = fakeCrewmate();
  const crewmate = state.reviewer ? fakeCrewmate() : builder;
  const shell = { env: {}, path: [] };
  const h = crewSetup(builder, {
    crewmates: [crewmate],
    alsoServes: ["claude"],
    bind: async (accountId: string | null): Promise<SessionBinding> => ({
      backend: "claude",
      accountId: accountId ?? "acct",
    }),
    taskCommands: { grant: () => shell, grantAppTools: () => shell },
    appToolCommands: () => state.commands === true,
    runbooks: bundledRunbooks(),
    githubRead: async () => "",
    githubWrite: async () => "",
    webRead: async () => "",
    openChange: async () => "",
    prepareChange: async () => "",
    mergeCardSteps: async () => undefined,
    checkChange: async () => "",
    readWorkflow: async () => "",
    downloadArtifact: async () => "",
    knowledge: (repos: RepoRegistry) =>
      new KnowledgeService({
        projects: { get: (id) => repos.get(id), list: () => repos.list() },
      }),
    programProcess: {
      spawn: () => {
        throw new Error("no program is started here");
      },
    },
    browsers: noPages,
    // What the core always gives a crewmate, and Crew leaves out (`leftOut`).
    integrations: { forTask: () => unreached, forReader: () => unreached },
    ...(state.plain
      ? {
          folders: {
            withoutGit: async () => "This folder has no git.",
            closed: async () => undefined,
            takenBy: async () => undefined,
          },
        }
      : {}),
    ...state.extras,
  } as unknown as SetupExtras);
  if (!state.alone)
    seedProject(h.db, {
      id: "quizlab",
      name: "QuizLab",
      path: scratchDir("crew-agents-"),
      origin: "https://github.com/nora/quizlab.git",
      delivery: state.delivery ?? "local-only",
    });
  const built = await h.supervisor.intake.commission({
    title: "Keep the answers",
    intent: { ...intentOf("a saved quiz loses its answers"), ...(state.readOnly ? { constraints: [{ kind: "read-only" as const }] } : {}) },
    ...(state.alone ? {} : { repoId: "quizlab" }),
    ...(state.shape ? { shape: state.shape } : {}),
  } as Parameters<typeof h.supervisor.intake.commission>[0]);
  await vi.waitFor(() => {
    if (builder.promptCalls.length === 0) throw new Error("not asked yet");
  });
  if (state.reviewer) {
    vi.mocked(h.workspace.branchHead).mockResolvedValue("0123456789abcdef0123456789abcdef01234567");
    await h.supervisor.intake.commission({
      title: "Review it",
      intent: intentOf("read the change before it merges"),
      shape: { review_of: built.taskId },
    } as Parameters<typeof h.supervisor.intake.commission>[0]);
    await vi.waitFor(() => {
      if (crewmate.promptCalls.length === 0) throw new Error("the reviewer is not asked yet");
    });
  }
  const spec = h.sessionSpecs.at(-1) as SessionSpec;
  const appTools = spec.appCommands ?? [];
  const texts: Record<string, string> = { prompt: spec.instructions.base, brief: crewmate.promptCalls.join("\n"), help: await commandHelp(appTools) };
  for (const tool of spec.tools) texts[`tool ${tool.name}`] = toolText(tool);
  const hasPages = h.specs.at(-1)?.browser !== undefined;
  if (hasPages) texts["browser help"] = await browserHelp();
  return {
    who: `crewmate, ${state.name}, ${state.commands ? "commands" : "tools"}`,
    texts,
    tools: [...spec.tools, ...appTools].map(({ name }) => name),
    commands: hasPages ? ["pomade-crew-browser"] : [],
  };
}
