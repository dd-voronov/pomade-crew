// What Crew's commands share: how a command line is answered in the form of Infinitary's commands, what a
// verb of Crew's own looks like in it, and the words for a Crew that cannot be reached.

import type { JsonValue } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import { answerTaskAxiCommand, answerTaskAxiLine, type AxiArguments, type AxiCommand, type AxiFlagKind, type TaskAxiCli } from "../process/ported/core/axi/cli.ts";
import { PORTED_WORDS as CHANNEL_WORDS } from "../process/ported/core/axi/crewCommandTool.ts";

/** For a call that takes long: how long it may, and what to say when no answer came by then. */
export type CallOptions = { timeoutMs: number; unanswered: string };

/** Calls a method of Crew's backend; rejects with `Unreachable` when it cannot answer. */
export type Call = (method: string, params: JsonValue, options?: CallOptions) => Promise<unknown>;

/** Crew cannot be reached; the message is the reason. */
export class Unreachable extends Error {}

export type CommandDeps = {
  /** The terminal's tab and project; undefined outside a Pomade terminal. */
  caller: Caller | undefined;
  cwd: string;
  version: string;
  /** Connects to Crew's backend; rejects with `Unreachable`. */
  connect: () => Promise<Call>;
};

export type Answer = { exitCode: number; stdout: string };

/** Crew's backend, reached, and whose terminal the command runs in. */
export type Reached = { ask: Call; caller: Caller };

/** Makes a command's verbs of Crew's own: each with its flags and a line on each, which a refused call repeats. */
export const ownCommandOf = <Connection>(command: string) => (
  usage: string,
  description: string,
  flags: Record<string, { kind: AxiFlagKind; help: string }>,
  run: (args: AxiArguments, connection: Connection) => Promise<Record<string, unknown>>,
): AxiCommand<Connection> => {
  const lines = Object.entries(flags).map(([flag, { help }]) => `${flag}: ${help}`);
  return {
    usage,
    description,
    flags: Object.fromEntries(Object.entries(flags).map(([flag, { kind }]) => [flag, kind])),
    flagHelp: {},
    helpAnswer: () => ({ description, ...(lines.length > 0 ? { flags: lines } : {}) }),
    parse: { underscores: true, refusalHelp: [`${command} ${usage}`, ...lines] },
    run,
  };
};

/** Answers one command line of the tool: what it prints and its exit code. `reach` is how the tool gets to the backend. */
export async function answerLine<Connection>(
  command: string,
  { caller, connect }: CommandDeps,
  argv: string[],
  toolOf: (reach: () => Promise<Reached>) => TaskAxiCli<Connection>,
): Promise<Answer> {
  // Why Crew could not be asked: said in the launcher's words, in place of whatever the failure left.
  let unreachable: string | undefined;
  const stop = (stdout: string): never => {
    unreachable = stdout;
    throw new Error("Crew cannot be reached");
  };
  const noAnswer = (error: unknown): never => {
    if (error instanceof Unreachable) return stop(CHANNEL_WORDS.unreachable({ tool: command, reason: error.message }));
    throw error;
  };
  const reach = async (): Promise<Reached> => {
    if (!caller) return stop(CHANNEL_WORDS.noChannel({ tool: command }));
    const call = await connect().catch(noAnswer);
    return { caller, ask: (method, params, options) => call(method, params, options).catch(noAnswer) };
  };
  const tool = toolOf(reach);
  // The whole line's own path keeps the word `update` for a launcher that updates itself; Crew's is a verb.
  const answer = (await answerTaskAxiCommand(tool, argv)) ?? (await answerTaskAxiLine(tool, argv));
  if (unreachable !== undefined) return { exitCode: 1, stdout: unreachable };
  // One line break at the end, as Infinitary's launcher prints an answer.
  return { exitCode: answer.exitCode, stdout: answer.stdout.replace(/\n+$/, "\n") };
}
