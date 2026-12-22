// The `pomade-crew-card` command: how an agent in a Pomade terminal puts a card up and reads cards. It is a
// thin client of Crew's backend. `emit`, `close`, `reply` and `revise-action` are Infinitary's tools as commands:
// their flags come from the call's schema, and their help, answers, refusals and exit codes are Infinitary's words. `show`, `list` and
// `search` are Crew's own, in the same form.

import { resolve } from "node:path";

import { CARD_STATES, type CardState } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";

import { CARD_METHODS, type Caller, type CardCallAnswer, type CardList, type CardRow, type EmitAnswer, type ReadAnswer } from "../cards/api.ts";
import { answerWords } from "../cards/answerText.ts";
import { CARD_CALLS, CARD_COMMAND, CLOSE_CALL, REPLY_CALL, REVISE_ACTION_CALL } from "../cards/cardCall.ts";
import { notThereText } from "../cards/notThereText.ts";
import { comesBackAt } from "../cards/putOff.ts";
import { leftOutText } from "../tasks/leftOutTexts.ts";
import { cardTimeWords } from "../tasks/timeWords.ts";
import { AxiError } from "../process/local/axiSdk.ts";
import { appToolAxi, type AppToolConnection, type AppToolReply } from "../process/ported/core/axi/appToolCommands.ts";
import { appToolTable } from "../process/ported/core/axi/appToolRegistry.ts";
import type { AxiArguments, AxiCommand } from "../process/ported/core/axi/cli.ts";
import { readCardBodyFile } from "../process/ported/core/pi/cardBodyFile.ts";
import { type Answer, answerLine, type Call, type CommandDeps, ownCommandOf, type Reached } from "./line.ts";

/** How many cards an answer lists unless `--limit` says. */
const LISTED = 30;
/**
 * A merge card goes up after its branch is compared with every private file, and its version may have to be pushed and
 * shown by a pull request: the longest Pomade lets a call take.
 */
const EMIT_MS = 60_000;

type Connection = AppToolConnection & Reached;

const time = (at: number): string => new Date(at).toISOString();

/** What `emit` prints for a card that is up. */
function shownWords({ title, cardId, pictures, leftOut, pullRequest, notThere }: Extract<EmitAnswer, { status: "shown" }>): string {
  const kept = pictures === 0 ? "" : `. Crew keeps ${pictures === 1 ? "a copy of 1 picture" : `copies of ${pictures} pictures`} with it.`;
  const merges = pullRequest?.maintainer === undefined ? "Merge waits for its checks" : `The account here cannot merge it, so the card is a note, and the maintainer of ${pullRequest.maintainer} decides`;
  const pushed = pullRequest ? `${kept === "" ? "." : ""} Pull request #${pullRequest.number} shows this version: ${pullRequest.url} ${merges}.` : "";
  const shown = `Card shown: ${title} (${cardId})${kept}${pushed}`;
  return [
    shown,
    ...(leftOut ? [`${leftOutText(leftOut.files)}\nYour branch is at ${leftOut.head.slice(0, 7)} now, which is what the card shows.`] : []),
    ...(notThere ? [notThereText(notThere)] : []),
  ].join("\n\n");
}

const CALL_METHODS: Readonly<Record<string, string>> = {
  [CLOSE_CALL.name]: CARD_METHODS.close,
  [REPLY_CALL.name]: CARD_METHODS.reply,
  [REVISE_ACTION_CALL.name]: CARD_METHODS.reviseAction,
};

/** `close`, `reply` or `revise-action`. */
async function change(ask: Call, caller: Caller, method: string, params: Record<string, unknown>): Promise<AppToolReply> {
  const { status, text } = (await ask(method, { caller, params } as JsonValue)) as CardCallAnswer;
  return { kind: "answer", answer: { text, ...(status === "answered" ? {} : { refused: status }) } };
}

/** `emit`. */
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
  const made = (await ask(CARD_METHODS.emit, request as JsonValue, { timeoutMs: EMIT_MS, unanswered: `the card took longer than ${EMIT_MS / 1000} seconds and may still go up: see \`${CARD_COMMAND} list\` before you show it again` })) as EmitAnswer;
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
  const { saved, thread, times } = read;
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
    times: cardTimeWords(times),
    asking: card.asking === true,
    ...(card.actions.length > 0 ? { actions: card.actions.map(({ id, label, default: isDefault }) => ({ id, label, default: isDefault === true })) } : {}),
    body: card.body,
    ...(thread.length > 0 ? { thread: thread.map(({ number, who, text, at }) => ({ number, who, text, at: time(at) })) } : {}),
  };
}

const ownCommand = ownCommandOf<Connection>(CARD_COMMAND);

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
      verbs: [
        { verb: "emit", tool: CARD_CALLS.emit.name, does: "show cards to the captain" },
        { verb: "close", tool: CLOSE_CALL.name, does: "take back a card of yours that no longer holds" },
        { verb: "reply", tool: REPLY_CALL.name, does: "write a line in the thread of a card of yours" },
        { verb: "revise-action", tool: REVISE_ACTION_CALL.name, does: "correct a required action's wrong words" },
      ],
    },
  ],
  true,
);

/** Answers one command line: what it prints and its exit code. */
export async function answerCommand(argv: string[], deps: CommandDeps): Promise<Answer> {
  const { cwd, version } = deps;
  return answerLine<Connection>(CARD_COMMAND, deps, argv, (reach) => {
    const connection = async (): Promise<Connection> => {
      const { ask, caller } = await reach();
      return { ask, caller, call: async (_command, _op, input) => {
          const { tool, params } = input as { tool: string; params: Record<string, unknown> };
          const method = CALL_METHODS[tool];
          return method === undefined ? emit(ask, caller, cwd, params) : change(ask, caller, method, params);
        } };
    };
    const ported = appToolAxi(CARD_COMMAND, Object.values(CARD_CALLS), version, connection, cwd, TABLE);
    return {
      ...ported,
      connect: connection,
      commands: { ...ported.commands, ...OWN_COMMANDS },
      bare: "this project's open cards",
      home: async ({ ask, caller }) => ({
        ...listAnswer((await ask(CARD_METHODS.list, { caller, state: "open", limit: LISTED })) as CardList, "0 open cards"),
        help: [`Run \`${CARD_COMMAND} --help\` for its commands`],
      }),
    };
  });
}
