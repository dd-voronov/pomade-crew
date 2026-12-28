// The `pomade-crew-task` command: how a crewmate reports on its task, notes its progress, files a follow-up and
// reads tasks. It answers the Group Leader's verbs on tasks too, by the names the ported texts give them. Each verb is a tool of Infinitary's as a command: its flags, help and refusals are Infinitary's,
// and the answers come from Crew's backend.

import type { JsonValue } from "pomade-kit/protocol";

import { appToolAxi, type AppToolConnection } from "../process/ported/core/axi/appToolCommands.ts";
import { APP_TOOL_COMMANDS, appToolTable } from "../process/ported/core/axi/appToolRegistry.ts";
import { type CrewmateAnswer, TASK_METHODS } from "../tasks/api.ts";
import { CREWMATE_COMMAND, FOLLOWUP_CALL, PROGRESS_CALL, REPORT_CALL, TASKS_CALL } from "../tasks/crewmateCall.ts";
import { callGroupLeaderTool, GROUP_LEADER_CALLS, GROUP_LEADER_VERBS, isGroupLeaderTool, notBuiltVerb, replyOf, seatVerbsOf } from "./groupLeaderVerbs.ts";
import { type Answer, answerLine, type CommandDeps } from "./line.ts";

const CALLS = [REPORT_CALL, PROGRESS_CALL, FOLLOWUP_CALL, TASKS_CALL];
const METHODS: Readonly<Record<string, string>> = {
  [REPORT_CALL.name]: TASK_METHODS.report,
  [PROGRESS_CALL.name]: TASK_METHODS.progress,
  [FOLLOWUP_CALL.name]: TASK_METHODS.followup,
  [TASKS_CALL.name]: TASK_METHODS.query,
};

const VERBS = APP_TOOL_COMMANDS.find(({ command }) => command === CREWMATE_COMMAND)?.verbs ?? [];
const OFFERED = VERBS.filter(({ tool }) => Object.hasOwn(METHODS, tool)).map(({ verb }) => verb);

/** Its verbs with the Group Leader's, so a text that names one of either is right. */
const TABLE = appToolTable(
  APP_TOOL_COMMANDS.map((def) => (def.command === CREWMATE_COMMAND ? { ...def, verbs: [...def.verbs, ...GROUP_LEADER_VERBS] } : def)),
  true,
);
const BUILT: readonly string[] = [...OFFERED, ...GROUP_LEADER_VERBS.map(({ verb }) => verb)];

/** Answers one command line: what it prints and its exit code. */
export async function answerTaskCommand(argv: string[], deps: CommandDeps): Promise<Answer> {
  const { cwd, version } = deps;
  const missing = [...VERBS.map(({ verb }) => verb as string), ...seatVerbsOf(CREWMATE_COMMAND)].find((verb) => verb === argv[0] && !BUILT.includes(verb));
  return answerLine<AppToolConnection>(CREWMATE_COMMAND, deps, missing === undefined ? argv : [missing], (reach) => {
    // Only a call needs the backend: the bare command and a verb there is not answer without it.
    const connection = (): Promise<AppToolConnection> =>
      Promise.resolve({
        call: async (_command, _op, input) => {
          const reached = await reach();
          const { ask, caller } = reached;
          const { tool, params } = input as { tool: string; params: Record<string, unknown> };
          if (isGroupLeaderTool(tool)) return callGroupLeaderTool(reached, tool, params);
          return replyOf((await ask(METHODS[tool] ?? "", { caller, params } as JsonValue)) as CrewmateAnswer);
        },
      });
    const ported = appToolAxi(CREWMATE_COMMAND, [...CALLS, ...GROUP_LEADER_CALLS], version, connection, cwd, TABLE);
    return {
      ...ported,
      commands: { ...ported.commands, ...(missing !== undefined ? { [missing]: notBuiltVerb(CREWMATE_COMMAND, missing) } : {}) },
      bare: "its commands",
      home: () => Promise.resolve({ commands: OFFERED, help: OFFERED.map((verb) => `Run \`${CREWMATE_COMMAND} ${verb} --help\` for ${verb}'s flags and examples`) }),
    };
  });
}
