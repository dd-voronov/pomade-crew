// The first mates for the screens while the crew works in its own sessions: what each does, the last exchange with it,
// and the Owner's message.

import type { ApiHandler } from "pomade-kit/sdk";

import { MATE_METHODS, type MateAnswer, type MateLine, type MateSend } from "../../mates/api.ts";
import { MATE_REFUSALS } from "../../mates/words.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { conversations } from "../mates/conversations.ts";
import { asJson, neededText, paramsOf } from "../params.ts";
import { FIRST_MATE } from "./cardShapes.ts";
import type { RunningGroup } from "./engines.ts";

/** What is read of `inf:conversation:last-turn`. */
export type EngineRound = { you: string; words?: string; reply: { text: string; problem?: boolean; words?: string } | null; takenBack?: true };
export type EngineLastTurn = EngineRound & { previous?: EngineRound | null };

/** The most the engine takes in one message (`CONVERSE_TEXT_MAX_CHARS`). */
const TEXT_MAX = 20_000;
const NOT_RUNNING = "Crew’s sessions of this group do not run yet. Try again in a moment.";

export type MateMethodsOptions = {
  workspace: string;
  running: () => readonly RunningGroup[];
  /** What keeps every session from its work, in a few words. */
  hindrance: () => string | undefined;
};

const linesOf = ({ you, words, reply }: EngineRound): MateLine[] => [{ who: "you", text: words ?? you }, ...(reply ? [{ who: "mate" as const, text: reply.words ?? reply.text }] : [])];

export function mateMethods({ workspace, running, hindrance }: MateMethodsOptions): Record<string, ApiHandler> {
  /** Those that were written down while the first mate worked in a terminal. */
  const past = conversations(workspace);
  const groupOf = (groupId: string): RunningGroup | undefined => running().find(({ group }) => group.id === groupId);

  const doingOf = ({ held, crashed }: { held?: string; crashed?: boolean }, busy: boolean, crewmates: number, isNew: boolean): string => {
    if (held === "paused") return "paused by you";
    if (held === "stopped") return "stopped by you";
    if (crashed !== undefined) return "cut off when Pomade quit";
    const hinders = hindrance();
    if (hinders !== undefined) return hinders;
    if (busy) return "working";
    if (crewmates > 0) return "watching the crew";
    return isNew ? "starts with your first message" : "idle";
  };

  const read = async (groupId: string): Promise<MateAnswer> => {
    const group = groupOf(groupId);
    if (!group) return { doing: "starting", own: true, exchange: [] };
    const { engine } = group;
    const [turn, state] = await Promise.all([engine.ask("inf:conversation:last-turn", []) as Promise<EngineLastTurn | null>, engine.ask("inf:conversation:state", []) as Promise<{ busy: boolean }>]);
    const waits = group.waiting().find(({ lane }) => lane === FIRST_MATE);
    const crewmates = ((await engine.ask("inf:tasks:board", [])) as { tasks: { status: string; activity: string | null }[] }).tasks.filter(({ status, activity }) => status === "active" && (activity === "running" || activity === "starting")).length;
    const rounds = turn ? [...(turn.previous ? [turn.previous] : []), turn].filter(({ takenBack }) => !takenBack) : [];
    return {
      doing: doingOf(waits ?? {}, state.busy, crewmates, turn === null),
      ...(waits && waits.held === undefined ? { cutOff: true } : {}),
      own: true,
      exchange: rounds.flatMap(linesOf),
    };
  };

  const send = async (groupId: string, given: string): Promise<MateSend> => {
    const text = given.trim();
    if (text === "") return { status: "refused", reason: MATE_REFUSALS.blank };
    if (text.length > TEXT_MAX) return { status: "refused", reason: MATE_REFUSALS.tooLong(TEXT_MAX) };
    const group = groupOf(groupId);
    if (!group) return { status: "refused", reason: NOT_RUNNING };
    try {
      await group.engine.ask("inf:converse", [text]);
      return { status: "done" };
    } catch (error) {
      return { status: "refused", reason: error instanceof Error ? error.message : String(error) };
    }
  };

  return closedToOthers(
    {
      [MATE_METHODS.read]: async (raw) => asJson(await read(neededText(paramsOf(raw), "groupId"))),
      [MATE_METHODS.send]: async (raw) => {
        const params = paramsOf(raw);
        return asJson(await send(neededText(params, "groupId"), neededText(params, "text")));
      },
      [MATE_METHODS.fresh]: () => asJson({ status: "refused", reason: "A new conversation cannot be started yet while the crew works in Crew’s own sessions." } satisfies MateSend),
      [MATE_METHODS.past]: (raw) => asJson({ conversations: past.list(neededText(paramsOf(raw), "groupId"), undefined) }),
      // No first mate works in a terminal, and only a terminal's hook asks.
      [MATE_METHODS.fold]: () => asJson({ text: "" }),
    },
    [],
  );
}
