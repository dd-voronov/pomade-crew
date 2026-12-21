// The `pomade-crew-card` command: how an agent in a Pomade terminal puts a card up and reads cards. It is a
// thin client of Crew's backend. `emit` is Infinitary's card command as ported: its flags come from the
// call's schema, and its help, answers, refusals and exit codes are Infinitary's words. `show`, `list` and
// `search` are Crew's own, in the same form.

import { resolve } from "node:path";

import { CARD_STATES, type CardState } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";

import { CARD_METHODS, type Caller, type CardList, type CardRow, type EmitAnswer, type ReadAnswer } from "../cards/api.ts";
import { answerWords } from "../cards/answerText.ts";
import { CARD_CALL, CARD_COMMAND } from "../cards/cardCall.ts";
import { comesBackAt } from "../cards/putOff.ts";
import { AxiError } from "../process/local/axiSdk.ts";
import { appToolAxi, type AppToolConnection, type AppToolReply } from "../process/ported/core/axi/appToolCommands.ts";
import { appToolTable } from "../process/ported/core/axi/appToolRegistry.ts";
import { answerTaskAxiLine, type AxiArguments, type AxiCommand, type AxiFlagKind, type TaskAxiCli } from "../process/ported/core/axi/cli.ts";
import { PORTED_WORDS as CHANNEL_WORDS } from "../process/ported/core/axi/crewCommandTool.ts";
import { readCardBodyFile } from "../process/ported/core/pi/cardBodyFile.ts";

/** How many cards an answer lists unless `--limit` says. */
const LISTED = 30;

/** Calls a method of Crew's backend; rejects with `Unreachable` when it cannot answer. */
export type Call = (method: string, params: JsonValue) => Promise<unknown>;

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

type Connection = AppToolConnection & { ask: Call; caller: Caller };

const time = (at: number): string => new Date(at).toISOString();

/** What `emit` prints for a card that is up. */
function shownWords({ title, cardId, pictures }: Extract<EmitAnswer, { status: "shown" }>): string {
  const kept = pictures === 0 ? "" : `. Crew keeps ${pictures === 1 ? "a copy of 1 picture" : `copies of ${pictures} pictures`} with it.`;
  return `Card shown: ${title} (${cardId})${kept}`;
}

/** A call to the backend as the ported command table makes it; only `emit_card` is one. */
async function emit(ask: Call, caller: Caller, cwd: string, params: Record<string, unknown>): Promise<AppToolReply> {
  const { body_file: path, ...rest } = params;
  let bodyFile: string | undefined;
  if (typeof path === "string") {
    try {
      // The agent names any file it can read, so the folder the ported reader keeps to is the whole disk.
      bodyFile = await readCardBodyFile(resolve(cwd, path), "/");
    } catch (error) {
      return { kind: "answer", answer: { text: error instanceof Error ? error.message : String(error), refused: "refused" } };
    }
  }
  const request = { caller, cwd, params: rest, ...(bodyFile !== undefined ? { bodyFile } : {}) };
  const made = (await ask(CARD_METHODS.emit, request as JsonValue)) as EmitAnswer;
  switch (made.status) {
    case "shown":
      return { kind: "answer", answer: { text: shownWords(made) } };
    case "refused":
      return { kind: "answer", answer: { text: made.refusal, refused: "refused" } };
    case "invalid":
      return { kind: "answer", answer: { text: made.message, refused: "invalid" } };
  }
}

/** A card in a list. A file Crew cannot read says so where its title would be. */
const listed = (row: CardRow): Record<string, unknown> =>
  row.status === "ok"
    ? { id: row.cardId, title: row.title, kind: row.kind, state: row.state, answer: row.answerLabel ?? "", changed: time(row.closedAt ?? row.revisedAt) }
    : { id: row.cardId, title: row.reason, kind: "", state: row.status, answer: "", changed: "" };

function listAnswer({ count, cards }: CardList, none: string): Record<string, unknown> {
  if (count === 0) return { count, cards: none };
  return {
    count,
    cards: cards.map(listed),
    ...(cards.length < count ? { help: [`${count - cards.length} more: narrow with --state, or raise --limit`] } : {}),
  };
}

function shown(cardId: string, read: ReadAnswer): Record<string, unknown> {
  if (read.status === "missing") throw new AxiError(`There is no card ${cardId}`, "NOT_FOUND", [`Run \`${CARD_COMMAND} list --all\` for the cards there are`]);
  if (read.status !== "ok") return { id: cardId, state: read.status, reason: read.reason };
  const { saved, thread } = read;
  const { card } = saved;
  const back = comesBackAt(saved);
  return {
    id: card.id,
    title: card.title,
    state: saved.state,
    ...(saved.state === "answered"
      ? {
          answer: {
            // As the agent is told it, and whole: a text too long to send points here.
            text: answerWords(saved, saved.answered),
            revision: saved.answered.revision,
            at: time(saved.answered.at),
          },
          ...(back !== undefined ? { comes_back: time(back) } : {}),
        }
      : {}),
    ...(saved.state === "withdrawn" ? { withdrawn: { ...(saved.withdrawn.reason !== undefined ? { reason: saved.withdrawn.reason } : {}), at: time(saved.withdrawn.at) } } : {}),
    owner: saved.owner.kind === "workspace" ? "workspace" : `${saved.owner.kind} ${saved.owner.id}`,
    revision: saved.revision,
    created: time(card.createdAt),
    revised: time(saved.revisedAt),
    asking: card.asking === true,
    ...(card.actions.length > 0 ? { actions: card.actions.map(({ id, label, default: isDefault }) => ({ id, label, default: isDefault === true })) } : {}),
    body: card.body,
    ...(thread.length > 0 ? { thread: thread.map(({ number, who, text, at }) => ({ number, who, text, at: time(at) })) } : {}),
  };
}

/** One of Crew's own verbs: its flags with a line on each, which a refused call repeats. */
function ownCommand(
  usage: string,
  description: string,
  flags: Record<string, { kind: AxiFlagKind; help: string }>,
  run: (args: AxiArguments, connection: Connection) => Promise<Record<string, unknown>>,
): AxiCommand<Connection> {
  const lines = Object.entries(flags).map(([flag, { help }]) => `${flag}: ${help}`);
  return {
    usage,
    description,
    flags: Object.fromEntries(Object.entries(flags).map(([flag, { kind }]) => [flag, kind])),
    flagHelp: {},
    helpAnswer: () => ({ description, ...(lines.length > 0 ? { flags: lines } : {}) }),
    parse: { underscores: true, refusalHelp: [`${CARD_COMMAND} ${usage}`, ...lines] },
    run,
  };
}

const LIST_FLAGS = {
  "--state": { kind: "value", help: `${CARD_STATES.join("|")}; every state unless given` },
  "--all": { kind: "switch", help: "the cards of every project, not this one's alone" },
  "--limit": { kind: "value", help: `how many cards to list, ${LISTED} unless given` },
} as const;

const refuseCall = (usage: string, message: string): never => {
  throw new AxiError(message, "VALIDATION_ERROR", [`${CARD_COMMAND} ${usage}`, ...Object.entries(LIST_FLAGS).map(([flag, { help }]) => `${flag}: ${help}`)]);
};

function listParams(usage: string, { flags }: AxiArguments, caller: Caller): { state?: CardState; limit: number; caller?: Caller } {
  const given = flags["--state"];
  const state = CARD_STATES.find((known) => known === given);
  if (given !== undefined && !state) refuseCall(usage, `--state is one of ${CARD_STATES.join(", ")}`);
  const limit = Number(flags["--limit"] ?? LISTED);
  if (!Number.isInteger(limit) || limit < 1) refuseCall(usage, "--limit is a whole number above 0");
  return { ...(state ? { state } : {}), limit, ...(flags["--all"] ? {} : { caller }) };
}

const SHOW = "show <card-id>";
const LIST = "list [--state <state>] [--all] [--limit <n>]";
const SEARCH = "search <words> [--state <state>] [--all] [--limit <n>]";

const OWN_COMMANDS: Record<string, AxiCommand<Connection>> = {
  show: ownCommand(SHOW, "Read one card: its state, the captain's answer, its body and its thread.", {}, async ({ positional }, { ask, caller }) => {
    const [cardId, ...more] = positional;
    if (cardId === undefined || more.length > 0) throw new AxiError("show takes one card's id", "VALIDATION_ERROR", [`${CARD_COMMAND} ${SHOW}`]);
    return shown(cardId, (await ask(CARD_METHODS.read, { cardId, caller })) as ReadAnswer);
  }),
  list: ownCommand(LIST, "List this project's cards, the open ones first.", LIST_FLAGS, async (args, { ask, caller }) => {
    if (args.positional.length > 0) refuseCall(LIST, "list takes flags only");
    return listAnswer((await ask(CARD_METHODS.list, listParams(LIST, args, caller))) as CardList, "0 cards");
  }),
  search: ownCommand(SEARCH, "Find this project's cards by the words of their title and body, best match first.", LIST_FLAGS, async (args, { ask, caller }) => {
    const words = args.positional.join(" ").trim();
    if (words === "") refuseCall(SEARCH, "search needs the words to look for");
    return listAnswer((await ask(CARD_METHODS.search, { ...listParams(SEARCH, args, caller), words })) as CardList, "0 matching cards");
  }),
};

const TABLE = appToolTable(
  [
    {
      command: CARD_COMMAND,
      description: "Show cards to the captain, and read, list and search the cards there are.",
      verbs: [{ verb: "emit", tool: CARD_CALL.name, does: "show cards to the captain" }],
    },
  ],
  true,
);

/** Answers one command line: what it prints and its exit code. */
export async function answerCommand(argv: string[], { caller, cwd, version, connect }: CommandDeps): Promise<Answer> {
  // Why Crew could not be asked: said in the launcher's words, in place of whatever the failure left.
  let unreachable: string | undefined;
  const stop = (stdout: string): never => {
    unreachable = stdout;
    throw new Error("Crew cannot be reached");
  };
  const noAnswer = (error: unknown): never => {
    if (error instanceof Unreachable) return stop(CHANNEL_WORDS.unreachable({ tool: CARD_COMMAND, reason: error.message }));
    throw error;
  };
  const connection = async (): Promise<Connection> => {
    if (!caller) return stop(CHANNEL_WORDS.noChannel({ tool: CARD_COMMAND }));
    const call = await connect().catch(noAnswer);
    const ask: Call = (method, params) => call(method, params).catch(noAnswer);
    return {
      ask,
      caller,
      call: async (_command, _op, input) => emit(ask, caller, cwd, "params" in input ? input.params : {}),
    };
  };
  const ported = appToolAxi(CARD_COMMAND, [CARD_CALL], version, connection, cwd, TABLE);
  const tool: TaskAxiCli<Connection> = {
    ...ported,
    connect: connection,
    commands: { ...ported.commands, ...OWN_COMMANDS },
    bare: "this project's open cards",
    home: async ({ ask, caller: here }) => ({
      ...listAnswer((await ask(CARD_METHODS.list, { caller: here, state: "open", limit: LISTED })) as CardList, "0 open cards"),
      help: [`Run \`${CARD_COMMAND} --help\` for its commands`],
    }),
  };
  const answer = await answerTaskAxiLine(tool, argv);
  if (unreachable !== undefined) return { exitCode: 1, stdout: unreachable };
  // One line break at the end, as Infinitary's launcher prints an answer.
  return { exitCode: answer.exitCode, stdout: answer.stdout.replace(/\n+$/, "\n") };
}
