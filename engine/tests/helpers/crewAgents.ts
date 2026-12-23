import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIONS, type ActionName } from "@shared/actions";
import { vi } from "vitest";
import { runTaskAxiCli } from "../../src/core/axi/cli";
import { type BridgeToolSpec, appToolAxi } from "../../src/core/axi/appToolCommands";
import { APP_TOOL_COMMANDS, isBridgedAppTool } from "../../src/core/axi/appToolRegistry";
import { withAppToolWords } from "../../src/core/axi/appToolWords";
import { offeredNames } from "../../src/core/leftOut";
import { appReadList } from "../../src/core/pi/appReads";
import { FIRSTMATE_GUIDES } from "../../src/core/prompts/firstmateGuides";
import type { SessionSpec } from "../../src/core/session/session";
import type { BoundTool } from "../../src/core/session/tools";
import { seedProject } from "../../src/core/workspace/seedProject";
import {
  bundledRunbooks,
  fakeCrewmate,
  intentOf,
  type SetupExtras,
  setup as crewSetup,
} from "./crewHarness";
import { fakeBinding } from "./fakeSession";
import { setup as firstmateSetup } from "./firstmateHarness";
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

/** The first mate as the core serves it, with every side of the host there that Crew has. */
export async function servedFirstmate(commands: boolean): Promise<Served> {
  const { agent, specs, session } = firstmateSetup({
    ...(commands ? { appToolCommands: () => true } : {}),
    seedTasks: [],
  });
  void agent.converse("How is the import going?");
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
  return { who: `first mate with ${commands ? "commands" : "tools"}`, texts, tools: spec.tools.map(({ name }) => name), commands: [] };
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

export type CrewState = {
  name: string;
  shape?: Record<string, unknown>;
  delivery?: "local" | "direct-pr" | "queue-pr";
  /** Without a project of its own. */
  alone?: true;
  readOnly?: true;
  commands?: boolean;
  extras?: Partial<SetupExtras>;
};

/** One crewmate, from its commission to its first turn. */
export async function servedCrewmate(state: CrewState): Promise<Served> {
  const crewmate = fakeCrewmate();
  const shell = { env: {}, path: [] };
  const h = crewSetup(crewmate, {
    alsoServes: ["claude"],
    bind: async (accountId) => ({ backend: "claude", accountId: accountId ?? "acct" }) as ReturnType<typeof fakeBinding>,
    taskCommands: { grant: () => shell, grantAppTools: () => shell },
    appToolCommands: () => state.commands === true,
    runbooks: bundledRunbooks(),
    githubRead: async () => "",
    githubWrite: async () => "",
    ...state.extras,
  } as unknown as SetupExtras);
  if (!state.alone)
    seedProject(h.db, {
      id: "quizlab",
      name: "QuizLab",
      path: scratchDir("crew-agents-"),
      origin: "https://github.com/nora/quizlab.git",
      delivery: state.delivery ?? "local",
    });
  await h.supervisor.intake.commission({
    title: "Keep the answers",
    intent: { ...intentOf("a saved quiz loses its answers"), ...(state.readOnly ? { constraints: [{ kind: "read-only" as const }] } : {}) },
    ...(state.alone ? {} : { repoId: "quizlab" }),
    ...(state.shape ? { shape: state.shape } : {}),
  } as Parameters<typeof h.supervisor.intake.commission>[0]);
  await vi.waitFor(() => {
    if (crewmate.promptCalls.length === 0) throw new Error("not asked yet");
  });
  const spec = h.sessionSpecs.at(-1) as SessionSpec;
  const appTools = spec.appCommands ?? [];
  const texts: Record<string, string> = { prompt: spec.instructions.base, brief: crewmate.promptCalls.join("\n"), help: await commandHelp(appTools) };
  for (const tool of spec.tools) texts[`tool ${tool.name}`] = toolText(tool);
  return {
    who: `crewmate, ${state.name}, ${state.commands ? "commands" : "tools"}`,
    texts,
    tools: [...spec.tools, ...appTools].map(({ name }) => name),
    commands: [],
  };
}
