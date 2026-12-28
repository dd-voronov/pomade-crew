// Follows the turns of the crewmates at work, from their tabs' states: a turn runs while the tab works or waits
// for the Owner, and ends when it is idle, has no agent running or is closed. At the end of a turn with a report the
// agent that started the crewmate is told of it, or is not (`src/tasks/reportSort.ts`), and a check-back the
// report asked for starts to count. After a turn with no report the crewmate is asked for one once, and when
// that does not move it, the agent that started it hears so once.
//
// A crewmate that is paused, or was cut off when Pomade quit, is asked for nothing and nobody is told of it. A report
// of its last turn is sorted at the end of the turn in which it goes on, unless that one has a newer.
//
// What is known of a task's turns is kept in the app's machine-local state, `turns/<task's folder>.json`, since
// a tab is this Mac's own: a restart forgets no report, no check-back and no question already asked. A time
// that passed while Crew was not running counts at its start.

import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import type { AgentTabChangedPayload } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { ReportEvent } from "../tasks/api.ts";
import { isQuiet } from "../tasks/held.ts";
import { checkBackText, type FiledFollowup, type Gone, nudgeText, reportNewsText, stallText } from "../tasks/newsTexts.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { sortReport } from "../tasks/reportSort.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { OpenCard } from "./crewmateCards.ts";
import type { CrewmateHolds, TabState } from "./crewmateHolds.ts";
import type { KeptTexts } from "./keptTexts.ts";
import { type TaskFiles, whenThere, writeWhole } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { openWaits, waitersOf } from "./taskWaits.ts";

/** How long a crewmate sits idle after a turn with no report before it is asked for one, and then before the agent that started it is told. */
export const NUDGE_MS = 10 * 60_000;
export const STALL_MS = 20 * 60_000;
/** The longest wait between two looks at the clock: a timer may stand still while the Mac sleeps. */
const LOOK_MS = 60_000;
/** The longest last report a text on a quiet crewmate quotes. */
const LAST_REPORT_MAX = 2000;

type Turns = {
  working: boolean;
  /** When the last turn ended. */
  idleSince?: number;
  /** A report that no turn's end has sorted yet: this turn's, or that of a turn at whose end the crewmate was held. */
  reported?: true;
  /** The last turn ended with a report, or its report said the work is finished: nobody asks for one. */
  rests?: true;
  /** Follow-ups filed that the agent that started the crewmate has not heard of. */
  filed: FiledFollowup[];
  /** The `needs_firstmate` this turn told already, and nothing new came since. */
  asked?: string;
  /** It was told once that the work is finished while a note of the crewmate's was up. */
  finishTold?: true;
  /** `due` is there from the end of the turn on. */
  checkBack?: { minutes: number; waitingFor: string; due?: number };
  /** When the crewmate was asked for a report; `nudgeTurn` while that question is what its turn is about. */
  nudgedAt?: number;
  nudgeTurn?: true;
  stallTold?: true;
};

/** A crewmate that has just started is in its first turn. */
const FIRST: Turns = { working: true, filed: [] };

export type CrewmateTurns = {
  /**
   * The crewmate reported, and the report is on its task's history. One that asks the Group Leader to act is told
   * at once; `already` when this turn told the same request before; `held` while nobody is told.
   */
  reported(folder: string, report: ReportEvent): "told" | "already" | "held";
  /** The crewmate filed a follow-up. */
  filed(folder: string, followup: FiledFollowup): void;
  /** An agent's tab changed: a turn may have begun or ended. */
  tabChanged(change: Pick<AgentTabChangedPayload, "tab" | "changes">): void;
  /**
   * Crew is ending the crewmate, and does it in `end`: while that runs nothing is due, and once the crewmate is
   * ended (`end` gives true) nobody asks it for a report, or tells the agent that started it that it is quiet.
   */
  ending(folder: string, end: () => Promise<boolean>): Promise<boolean>;
  /** What the crewmate was on when its session ended: a turn, or a wait for its check-back. */
  underWay(folder: string): "turn" | "check-back" | undefined;
  /** A held crewmate is sent on: what its last turn left to wait for is over, and the time it was held does not count. */
  sentOn(folder: string, isOnTurn: boolean): void;
  /** Whether Crew is ending the crewmate now. */
  isEnding(folder: string): boolean;
  /** The task closed: nothing of its turns is kept. */
  forget(folder: string): void;
  /** Reads the tabs there are, then does what the time has come for. */
  look(): Promise<void>;
  stop(): void;
};

export type CrewmateTurnsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The app's machine-local state. */
  state: string;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => Pick<HostClient["agentTabs"], "list"> | undefined;
  /** The open cards of a task's crewmate. */
  openCards: (task: TaskRecord) => OpenCard[];
  holds: Pick<CrewmateHolds, "of" | "seen" | "release">;
  /** The texts on their way to crewmates, and to the agents that started them, by the task's folder. */
  messages: Pick<KeptTexts, "deliver" | "of">;
  news: Pick<KeptTexts, "deliver">;
  /** A crewmate's turn ended, and its report is sorted. */
  turnEnded: (folder: string) => void;
  say: (words: string) => void;
  now?: () => number;
};

export function crewmateTurns({ files, index, state, agentTabs, openCards, holds, messages, news, turnEnded, say, now = Date.now }: CrewmateTurnsOptions): CrewmateTurns {
  const fileOf = (folder: string): string => join(state, "turns", `${folder}.json`);
  const read = (folder: string): Turns => {
    const text = whenThere(() => readFileSync(fileOf(folder), "utf8"));
    if (text === undefined) return FIRST;
    try {
      return JSON.parse(text) as Turns;
    } catch (error) {
      say(`the turns kept of ${folder} cannot be read: ${String(error)}`);
      return FIRST;
    }
  };
  const keep = (folder: string, turns: Turns): void => {
    mkdirSync(dirname(fileOf(folder)), { recursive: true });
    writeWhole(fileOf(folder), `${JSON.stringify(turns)}\n`);
  };

  const taskIn = (folder: string): TaskRecord | undefined => {
    const found = files.read(folder);
    return found.status === "ok" ? found.task : undefined;
  };
  const atWork = (): { folder: string; task: TaskRecord }[] =>
    index.list({ state: "active" }).tasks.flatMap((row) => {
      const folder = folderOfPath(row.path);
      const task = row.status === "ok" ? taskIn(folder) : undefined;
      return task?.status === "active" && task.crewmate ? [{ folder, task }] : [];
    });
  const lastReport = (folder: string): ReportEvent | undefined => files.history(folder).filter((event) => event.kind === "report").at(-1);

  const tell = (folder: string, task: TaskRecord, report: ReportEvent, filed: FiledFollowup[], midTurn: boolean): void => {
    if (!task.startedBy) return;
    news.deliver(
      folder,
      reportNewsText({
        task,
        report,
        file: join(files.folder, folder, report.file),
        filed,
        unstarted: openWaits(files, index, task).filter(({ status }) => status === "open"),
        held: waitersOf(files, index, task),
        card: openCards(task).length > 0,
        midTurn,
      }),
    );
  };

  /** The tasks whose crewmate Crew is ending now. */
  const beingEnded = new Set<string>();

  /** A new turn: whatever the last one left to wait for is over. */
  const begun = ({ filed, finishTold, nudgedAt, nudgeTurn, reported, asked }: Turns): Turns => ({
    working: true,
    filed,
    ...(reported ? { reported } : {}),
    ...(reported && asked !== undefined ? { asked } : {}),
    ...(finishTold ? { finishTold } : {}),
    // The turn the question started is not a new one of the crewmate's own.
    ...(nudgedAt !== undefined && !nudgeTurn ? { nudgedAt, nudgeTurn: true } : {}),
  });

  const ended = (folder: string, task: TaskRecord, turns: Turns): Turns => {
    const at = now();
    const { working: _working, reported, asked, checkBack, ...rest } = turns;
    if (isQuiet(holds.of(folder)?.state)) return { ...rest, working: false, idleSince: at, ...(reported ? { reported } : {}), ...(asked !== undefined ? { asked } : {}) };
    const report = reported ? lastReport(folder) : undefined;
    // A turn with no report after one that said the work is finished owes none.
    if (!report) return { ...rest, working: false, idleSince: at, ...(lastReport(folder)?.declared.finished ? { rests: true } : {}) };
    const { needsFirstmate, finished, waitingOnCaptain, stop } = report.declared;
    const waits = openWaits(files, index, task);
    const cards = openCards(task);
    const { row, wake } = sortReport({
      ...(needsFirstmate !== undefined ? { needsFirstmate: asked === needsFirstmate && turns.filed.length === 0 ? "told" : "new" } : {}),
      finished: finished === true,
      waitingOnCaptain: waitingOnCaptain !== undefined,
      stop: stop !== undefined,
      ...(cards.length > 0 ? { card: cards.some(({ decides }) => decides) ? "decision" : "note" } : {}),
      finishTold: turns.finishTold === true,
      holdsWork: waitersOf(files, index, task).length > 0,
      filed: turns.filed.length > 0,
      waitsOnUnstarted: waits.some(({ status }) => status === "open"),
      moving: checkBack !== undefined || waits.length > 0 || messages.of(folder)?.status === "waiting",
    });
    if (wake) tell(folder, task, report, turns.filed, false);
    return {
      ...rest,
      working: false,
      idleSince: at,
      rests: true,
      filed: wake ? [] : turns.filed,
      ...(row === "answer-up" ? { finishTold: true } : {}),
      ...(checkBack ? { checkBack: { ...checkBack, due: at + checkBack.minutes * 60_000 } } : {}),
    };
  };

  /** What the tab says of the turn; `needs-you` says nothing new: the turn goes on once the Owner has answered. */
  const seen = (folder: string, task: TaskRecord, tab: TabState): "ended" | undefined => {
    holds.seen(folder, tab);
    const turns = read(folder);
    if (tab === "working" && !turns.working) keep(folder, begun(turns));
    if (tab === "working" || tab === "needs-you" || !turns.working) return undefined;
    keep(folder, ended(folder, task, turns));
    turnEnded(folder);
    return "ended";
  };

  /** Does what the time has come for on a task whose crewmate has no turn; the next moment to look, if there is one. */
  const due = (folder: string, task: TaskRecord, gone: Gone | undefined): number | undefined => {
    if (beingEnded.has(folder) || isQuiet(holds.of(folder)?.state)) return undefined;
    const turns = read(folder);
    const { idleSince, checkBack, nudgedAt } = turns;
    if (turns.working || idleSince === undefined) return undefined;
    if (checkBack?.due !== undefined) {
      if (checkBack.due > now()) return checkBack.due;
      const { checkBack: _over, ...rest } = turns;
      messages.deliver(folder, checkBackText(task, checkBack.waitingFor));
      keep(folder, rest);
      return undefined;
    }
    if (turns.rests || turns.stallTold) return undefined;
    // Something else moves it: work it waits on, or the Owner's answer to its card.
    if (openWaits(files, index, task).length > 0 || openCards(task).length > 0) return undefined;
    const asks = !gone && nudgedAt === undefined;
    // A text on its way starts a turn itself.
    if (asks && messages.of(folder)?.status === "waiting") return undefined;
    const at = asks ? idleSince + NUDGE_MS : nudgedAt === undefined ? idleSince + STALL_MS : Math.max(nudgedAt, idleSince) + STALL_MS - NUDGE_MS;
    if (at > now()) return at;
    if (asks) {
      messages.deliver(folder, nudgeText(task));
      keep(folder, { ...turns, nudgedAt: now() });
      return now() + STALL_MS - NUDGE_MS;
    }
    if (task.startedBy) {
      const last = lastReport(folder);
      news.deliver(
        folder,
        stallText(task, {
          idleMs: now() - idleSince,
          nudged: nudgedAt !== undefined && messages.of(folder)?.status !== "waiting",
          last: last && (last.summary ?? last.text).slice(0, LAST_REPORT_MAX),
          gone,
        }),
      );
    }
    keep(folder, { ...turns, stallTold: true });
    return undefined;
  };

  /** One task's trouble does not keep the others from their turn. */
  const each = <T>(work: (folder: string, task: TaskRecord) => T): T[] =>
    atWork().flatMap(({ folder, task }) => {
      try {
        return [work(folder, task)];
      } catch (error) {
        say(`the turn of ${task.key} could not be followed: ${String(error)}`);
        return [];
      }
    });

  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  let looking: Promise<void> | undefined;

  const lookOnce = async (): Promise<void> => {
    clearTimeout(timer);
    // Without the tabs nobody knows whether a turn runs, so nothing is due.
    const tabs = await agentTabs()?.list().catch(() => undefined);
    if (stopped) return;
    const times = tabs
      ? each((folder, task) => {
          const { tabId, sessionId } = task.crewmate ?? { tabId: null };
          const tab = tabOfAgent({ tabId, sessionId: sessionId ?? null }, tabs)?.state ?? "closed";
          seen(folder, task, tab);
          return due(folder, task, tab === "closed" || tab === "exited" ? tab : undefined);
        })
      : [];
    const next = Math.min(...times.flatMap((at) => at ?? []), now() + LOOK_MS);
    timer = setTimeout(() => void look(), Math.max(next - now(), 0));
  };
  const look = (): Promise<void> => (looking ??= lookOnce().finally(() => (looking = undefined)));

  return {
    reported(folder, report) {
      // One that was cut off and reports went on by itself, however short its turn is.
      if (holds.of(folder)?.state === "cut-off") holds.release(folder);
      const kept = read(folder);
      const { checkBack: _earlier, ...turns } = kept.working ? kept : begun(kept);
      const { checkBack, needsFirstmate } = report.declared;
      const next: Turns = { ...turns, reported: true, ...(checkBack ? { checkBack } : {}) };
      if (needsFirstmate === undefined) {
        // What this report says is new, whatever an earlier one told.
        const { asked: _asked, ...held } = next;
        keep(folder, held);
        return "held";
      }
      if (turns.asked === needsFirstmate) {
        keep(folder, next);
        return "already";
      }
      if (isQuiet(holds.of(folder)?.state)) {
        keep(folder, next);
        return "held";
      }
      const task = taskIn(folder);
      if (task) tell(folder, task, report, turns.filed, true);
      keep(folder, { ...next, asked: needsFirstmate, filed: [] });
      return "told";
    },
    filed(folder, followup) {
      const kept = read(folder);
      const turns = kept.working ? kept : begun(kept);
      keep(folder, { ...turns, filed: [...turns.filed, followup] });
    },
    tabChanged({ tab, changes }) {
      const followed = each((folder, task) => {
        const { tabId, sessionId } = task.crewmate ?? { tabId: null };
        return tabOfAgent({ tabId, sessionId: sessionId ?? null }, [tab]) && seen(folder, task, changes.includes("closed") ? "closed" : tab.state);
      });
      // What the turn left to wait for may be due before the next look.
      if (followed.includes("ended")) void look();
    },
    async ending(folder, end) {
      beingEnded.add(folder);
      try {
        const over = await end();
        if (over) {
          const task = taskIn(folder);
          // Its last turn may have ended just now, before its tab said so.
          if (task) seen(folder, task, "closed");
          const { checkBack: _over, ...turns } = read(folder);
          keep(folder, { ...turns, rests: true });
        }
        return over;
      } finally {
        beingEnded.delete(folder);
      }
    },
    underWay(folder) {
      const { working, checkBack } = read(folder);
      if (working) return "turn";
      return checkBack ? "check-back" : undefined;
    },
    sentOn(folder, isOnTurn) {
      if (isOnTurn) return;
      const { checkBack: _over, nudgedAt: _asked, nudgeTurn: _turn, stallTold: _told, ...turns } = read(folder);
      keep(folder, { ...turns, working: false, idleSince: now() });
    },
    isEnding: (folder) => beingEnded.has(folder),
    forget: (folder) => rmSync(fileOf(folder), { force: true }),
    look,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
