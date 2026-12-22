// The `pomade-crew-task` command: how a crewmate reports on its task, notes its progress, files a follow-up and
// reads tasks. Each verb is a tool of Infinitary's as a command: its flags, help and refusals are Infinitary's,
// and the answers come from Crew's backend.

import type { JsonValue } from "pomade-kit/protocol";

import { AxiError } from "../process/local/axiSdk.ts";
import { appToolAxi, type AppToolConnection } from "../process/ported/core/axi/appToolCommands.ts";
import { APP_TOOL_COMMANDS, appToolTable } from "../process/ported/core/axi/appToolRegistry.ts";
import type { AxiCommand } from "../process/ported/core/axi/cli.ts";
import { NOT_BUILT, notBuiltAnswer } from "../process/tools/notBuilt.ts";
import { type CrewmateAnswer, TASK_METHODS } from "../tasks/api.ts";
import { CREWMATE_COMMAND, FOLLOWUP_CALL, PROGRESS_CALL, REPORT_CALL, TASKS_CALL } from "../tasks/crewmateCall.ts";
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

/** A verb Infinitary's texts name and Crew does not have: answered so, whatever its flags, and in no help. */
function notBuilt(verb: string): AxiCommand<AppToolConnection> {
  return {
    usage: verb,
    description: "",
    run: () => {
      throw new AxiError(notBuiltAnswer(`${CREWMATE_COMMAND} ${verb}`), NOT_BUILT);
    },
  };
}

/** Answers one command line: what it prints and its exit code. */
export async function answerTaskCommand(argv: string[], deps: CommandDeps): Promise<Answer> {
  const { cwd, version } = deps;
  const missing = VERBS.map(({ verb }) => verb as string).find((verb) => verb === argv[0] && !(OFFERED as string[]).includes(verb));
  return answerLine<AppToolConnection>(CREWMATE_COMMAND, deps, missing === undefined ? argv : [missing], (reach) => {
    // Only a call needs the backend: the bare command and a verb there is not answer without it.
    const connection = (): Promise<AppToolConnection> =>
      Promise.resolve({
        call: async (_command, _op, input) => {
          const { ask, caller } = await reach();
          const { tool, params } = input as { tool: string; params: Record<string, unknown> };
          const made = (await ask(METHODS[tool] ?? "", { caller, params } as JsonValue)) as CrewmateAnswer;
          switch (made.status) {
            case "answered":
              return { kind: "answer", answer: { text: made.text } };
            case "refused":
              return { kind: "answer", answer: { text: made.refusal, refused: "refused" } };
            case "invalid":
              return { kind: "answer", answer: { text: made.message, refused: "invalid" } };
          }
        },
      });
    const ported = appToolAxi(CREWMATE_COMMAND, CALLS, version, connection, cwd, appToolTable(APP_TOOL_COMMANDS, true));
    return {
      ...ported,
      commands: { ...ported.commands, ...(missing !== undefined ? { [missing]: notBuilt(missing) } : {}) },
      bare: "its commands",
      home: () => Promise.resolve({ commands: OFFERED, help: OFFERED.map((verb) => `Run \`${CREWMATE_COMMAND} ${verb} --help\` for ${verb}'s flags and examples`) }),
    };
  });
}
