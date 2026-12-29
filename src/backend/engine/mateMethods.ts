// The Group Leaders for the screens while the crew works in its own sessions: what each does, the last exchange with it,
// which an answer on a card is as well once the Group Leader said something to it, and the Owner's message.

import type { ApiHandler } from "pomade-kit/sdk";

import { MATE_METHODS, type MateAnswer, type MateLine, type MateSend } from "../../mates/api.ts";
import { MATE_REFUSALS } from "../../mates/words.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { asJson, neededText, paramsOf } from "../params.ts";
import { GROUP_LEADER } from "./cardShapes.ts";
import type { RunningGroup } from "./engines.ts";

/** What is read of `inf:conversation:last-turn`. */
export type EngineRound = { askId?: string; you: string; words?: string; reply: { text: string; problem?: boolean; words?: string } | null; takenBack?: true; sentAt?: number };
export type EngineLastTurn = EngineRound & { previous?: EngineRound | null };

/** The most the engine takes in one message (`CONVERSE_TEXT_MAX_CHARS`). */
const TEXT_MAX = 20_000;
const NOT_RUNNING = "Crew’s sessions of this group do not run yet. Try again in a moment.";

export type MateMethodsOptions = {
  running: () => readonly RunningGroup[];
  /** What keeps every session from its work, in a few words. */
  hindrance: () => string | undefined;
  /** When the group's last conversation with its Group Leader ended, 0 while there was none. */
  endedAt: (groupId: string) => number;
  /** Whether the First Mate brought this message. */
  isPassed?: (groupId: string, askId: string) => boolean;
};

const VIA = { via: "first-mate" } as const;
const linesOf = ({ you, words, reply }: EngineRound, isVia: boolean): MateLine[] => [{ who: "you", text: words ?? you, ...(isVia ? VIA : {}) }, ...(reply ? [{ who: "mate" as const, text: reply.words ?? reply.text }] : [])];

export function mateMethods({ running, hindrance, endedAt, isPassed = () => false }: MateMethodsOptions): Record<string, ApiHandler> {
  const groupOf = (groupId: string): RunningGroup | undefined => running().find(({ group }) => group.id === groupId);

  const doingOf = ({ held, crashed }: { held?: string; crashed?: boolean }, busy: boolean, crewmates: number, isNew: boolean): string => {
    if (held === "paused") return "paused by you";
    if (held === "stopped") return "stopped by you";
    if (crashed !== undefined) return "cut off when Pomade quit";
    const hinders = hindrance();
    if (hinders !== undefined) return hinders;
    if (busy) return "working";
    if (isNew) return "starts with your first message";
    return crewmates > 0 ? "watching the crew" : "idle";
  };

  const read = async (groupId: string): Promise<MateAnswer> => {
    const group = groupOf(groupId);
    if (!group) return { doing: "starting", own: true, exchange: [] };
    const { engine } = group;
    const [turn, state] = await Promise.all([engine.ask("inf:conversation:last-turn", []) as Promise<EngineLastTurn | null>, engine.ask("inf:conversation:state", []) as Promise<{ busy: boolean }>]);
    // What a new one waits for is the Owner's first message, and nothing of it was cut off.
    const isNew = engine.sessions.mate.present() === undefined;
    const waits = isNew ? undefined : group.waiting().find(({ lane }) => lane === GROUP_LEADER);
    const crewmates = ((await engine.ask("inf:tasks:board", [])) as { tasks: { status: string; activity: string | null }[] }).tasks.filter(({ status, activity }) => status === "active" && (activity === "running" || activity === "starting")).length;
    const queued = engine.sessions.mate.waiting();
    const isQueued = ({ askId }: EngineRound): boolean => queued.some(({ id }) => id === askId);
    const isPresent = (at = Number.POSITIVE_INFINITY): boolean => at >= endedAt(groupId);
    const rounds = turn ? [...(turn.previous ? [turn.previous] : []), turn].filter((round) => !round.takenBack && isPresent(round.sentAt) && !isQueued(round)) : [];
    const answered = engine.sessions.mate.answered();
    if (answered && isPresent(answered.at)) {
      // The engine has it only while the Group Leader said nothing later to a message: before it stands all that has a reply.
      const isLater = ({ reply, sentAt = Number.POSITIVE_INFINITY }: EngineRound): boolean => reply === null && sentAt > answered.at;
      const at = rounds.findIndex(isLater);
      rounds.splice(at < 0 ? rounds.length : at, 0, { you: answered.you, reply: { text: answered.text }, sentAt: answered.at });
    }
    return {
      doing: doingOf(waits ?? {}, state.busy, crewmates, turn === null || isNew),
      ...(waits && waits.held === undefined ? { cutOff: true } : {}),
      own: true,
      exchange: [...rounds.flatMap((round) => linesOf(round, round.askId !== undefined && isPassed(groupId, round.askId))), ...queued.map(({ id, text, cancels }): MateLine => ({ who: "you", text, queued: true, ...(cancels ? { cancel: id } : {}), ...(isPassed(groupId, id) ? VIA : {}) }))],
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
      // No Group Leader works in a terminal, and only a terminal's hook asks.
      [MATE_METHODS.fold]: () => asJson({ text: "" }),
    },
    [],
  );
}
