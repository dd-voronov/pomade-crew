// `pomade-crew direction`: the Group Leader adds, replaces, removes and reads standing directions. What it does and what
// `from` cites is in Infinitary's words; the answers come from Crew's backend.

import type { JsonValue } from "pomade-kit/protocol";

import { type ChangeRequest, DIRECTION_METHODS, type ServedAnswer } from "../directions/api.ts";
import { scopeOf, shownId } from "../directions/texts.ts";
import { AxiError } from "../process/local/axiSdk.ts";
import type { AxiCommand } from "../process/ported/core/axi/cli.ts";
import { PORTED_WORDS as WORDS } from "../process/ported/shared/actions.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { ownCommandOf, type Reached } from "./line.ts";

const DIRECTION = "direction add|replace|remove|list";
const FLAGS = {
  "--id": { kind: "value", help: "with replace and remove: the direction's d: id, or a start of it" },
  "--text": { kind: "value", help: "with add and replace: the direction, one sentence or two" },
  "--scope": { kind: "value", help: "everywhere, group, captain (first mate only), or a project's id; replace keeps the scope unless given" },
  "--from": { kind: "value", help: "where the captain said or chose it: a card's id, or message:<id>" },
  "--why": { kind: "value", help: "without --from: why you suggest it, one sentence the captain reads" },
  "--suggested-by": { kind: "value", help: "without --from: the key of the task whose crewmate suggested it, when it was not you" },
} as const;

type Op = "add" | "replace" | "remove" | "list";
const VERBS: Readonly<Record<Op, { needs: readonly string[]; takes: readonly string[] }>> = {
  add: { needs: ["--text", "--scope"], takes: ["--from", "--why", "--suggested-by"] },
  replace: { needs: ["--id", "--text"], takes: ["--scope", "--from", "--why", "--suggested-by"] },
  remove: { needs: ["--id"], takes: ["--from"] },
  list: { needs: [], takes: [] },
};
const isOp = (verb: string | undefined): verb is Op => verb !== undefined && Object.hasOwn(VERBS, verb);

const wrong = (message: string): never => {
  throw new AxiError(message, "VALIDATION_ERROR", [`${TASK_COMMAND} ${DIRECTION}`, ...Object.entries(FLAGS).map(([flag, { help }]) => `${flag}: ${help}`)]);
};

function listed(answer: ServedAnswer): Record<string, unknown> {
  if (answer.status === "refused") throw new AxiError(answer.refusal, "REFUSED");
  const { lines, turnedDown } = answer;
  return {
    count: lines.length,
    directions:
      lines.length === 0
        ? "0 directions"
        : lines.map((line) => ({
            id: shownId(line.id),
            ...scopeOf(line),
            state: line.isNew ? "new" : line.heard ? "approved" : "approved in the file alone",
            heard: line.heard ? Object.values(line.heard).join(" ") : "",
            suggested_by: line.suggestedBy ?? "",
            why: line.why ?? "",
            text: line.text,
          })),
    ...(turnedDown.length > 0 ? { never_suggest_again: turnedDown.map(({ how, text }) => ({ how, text })) } : {}),
  };
}

export const directionCommand = <Connection extends Reached>(): AxiCommand<Connection> =>
  ownCommandOf<Connection>(TASK_COMMAND)(DIRECTION, WORDS.directionLine(), FLAGS, async ({ positional, flags }, { ask, caller }) => {
    const [op, ...more] = positional;
    if (!isOp(op)) return wrong("direction takes one of add, replace, remove, list");
    if (more.length > 0) wrong(`direction ${op} takes flags only: quote the text`);
    const { needs, takes } = VERBS[op];
    const extra = Object.keys(flags).find((flag) => !needs.includes(flag) && !takes.includes(flag));
    if (extra !== undefined) wrong(`direction ${op} does not take ${extra}`);
    const missing = needs.find((flag) => flags[flag] === undefined);
    if (missing !== undefined) wrong(`direction ${op} needs ${missing}`);
    if (op === "list") return listed((await ask(DIRECTION_METHODS.read, { caller })) as ServedAnswer);
    const params = { op, ...Object.fromEntries(Object.entries(flags).map(([flag, value]) => [flag.slice(2).replaceAll("-", "_"), value])) };
    const made = (await ask(DIRECTION_METHODS.change, { caller, params } as ChangeRequest as unknown as JsonValue)) as CrewmateAnswer;
    if (made.status === "answered") return { result: made.text };
    throw new AxiError(made.status === "refused" ? made.refusal : made.message, made.status === "refused" ? "REFUSED" : "VALIDATION_ERROR");
  });
