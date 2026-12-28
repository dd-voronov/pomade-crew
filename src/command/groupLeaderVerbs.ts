// The Group Leader's verbs on tasks, `create`, `update`, `link` and `settle`, as both commands serve them:
// `pomade-crew`, the Group Leader's, and `pomade-crew-task`, whose verbs the ported texts call them.

import type { JsonValue } from "pomade-kit/protocol";

import type { JsonSchema } from "../cards/callShape.ts";
import type { AppToolReply } from "../process/ported/core/axi/appToolCommands.ts";
import type { AppToolCommandDef } from "../process/ported/core/axi/appToolRegistry.ts";
import type { AxiCommand } from "../process/ported/core/axi/cli.ts";
import { AxiError } from "../process/local/axiSdk.ts";
import { SEAT_COMMANDS } from "../process/ported/core/axi/seatRegistry.ts";
import { NOT_BUILT, notBuiltAnswer } from "../process/tools/notBuilt.ts";
import { type CrewmateAnswer, TASK_METHODS } from "../tasks/api.ts";
import { CREATE_CALL, LINK_CALL, SETTLE_CALL, UPDATE_CALL } from "../tasks/groupLeaderCall.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import type { Reached } from "./line.ts";

export const GROUP_LEADER_CALLS: readonly { name: string; description: string; parameters: JsonSchema }[] = [CREATE_CALL, UPDATE_CALL, LINK_CALL, SETTLE_CALL];

/** The verbs, each with its tool and the optional fields its template shows. */
export const GROUP_LEADER_VERBS: AppToolCommandDef["verbs"] = [
  { verb: "create", tool: CREATE_CALL.name, does: "file a task without starting it", shows: ["short_title"], showsWhenNeeded: ["blocked_by", "start_policy"] },
  { verb: "update", tool: UPDATE_CALL.name, does: "change, start or drop a task", showsWhenNeeded: ["title", "start_now", "drop", "reason"] },
  { verb: "link", tool: LINK_CALL.name, does: "link two tasks" },
  { verb: "settle", tool: SETTLE_CALL.name, does: "close a task as done, or discard it", showsWhenNeeded: ["why", "closing_sentence"] },
];

const METHODS: Readonly<Record<string, string>> = {
  [CREATE_CALL.name]: TASK_METHODS.create,
  [UPDATE_CALL.name]: TASK_METHODS.update,
  [LINK_CALL.name]: TASK_METHODS.link,
  [SETTLE_CALL.name]: TASK_METHODS.settle,
};

export const isGroupLeaderTool = (tool: string): boolean => Object.hasOwn(METHODS, tool);

/** An update may start a crewmate, and a settle ends one and drops its branch: the longest Pomade lets a call take. */
const LONG_MS = 60_000;

export const replyOf = (made: CrewmateAnswer): AppToolReply => {
  switch (made.status) {
    case "answered":
      return { kind: "answer", answer: { text: made.text } };
    case "refused":
      return { kind: "answer", answer: { text: made.refusal, refused: "refused" } };
    case "invalid":
      return { kind: "answer", answer: { text: made.message, refused: "invalid" } };
  }
};

export async function callGroupLeaderTool({ ask, caller }: Reached, tool: string, params: Record<string, unknown>): Promise<AppToolReply> {
  const made = await ask(METHODS[tool] ?? "", { caller, params } as JsonValue, {
    timeoutMs: LONG_MS,
    unanswered: `the call took longer than ${LONG_MS / 1000} seconds and may still come about: see \`${TASK_COMMAND} show <task>\` before you make it again`,
  });
  return replyOf(made as CrewmateAnswer);
}

/** The verbs the ported texts give a command for the Group Leader; Crew answers those it has not built. */
export const seatVerbsOf = (command: string): string[] => SEAT_COMMANDS.find((each) => each.command === command)?.verbs.map(({ verb }) => verb) ?? [];

/** A verb the ported texts name and Crew does not have: answered so, whatever its flags, and in no help. */
export function notBuiltVerb<Connection>(command: string, verb: string): AxiCommand<Connection> {
  return {
    usage: verb,
    description: "",
    run: () => {
      throw new AxiError(notBuiltAnswer(`${command} ${verb}`), NOT_BUILT);
    },
  };
}
