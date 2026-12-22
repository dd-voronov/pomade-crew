// Writes down what goes on with each started task: a line of its history whenever its state changes
// (`src/tasks/times.ts` says which there are, and sums them). The state follows from the crewmate's tab and from the
// cards of its that ask the Owner to decide, and from what holds it (`crewmateHolds.ts`).
//
// The history is synced and may be read by another Mac, whose Pomade knows nothing of the crewmate's tab. So a Mac writes
// of the tasks whose crewmate it has had in a tab of its own, and of no others. Which those are, and the last moment Crew
// saw its tabs, is in the app's machine-local state, `work-states.json`.
//
// A gap, when Crew or Pomade did not run or the Mac slept, is no work, whatever the crewmate did meanwhile: it is `waiting`
// while a card asks the Owner to decide, and `stopped` for the rest; a pause goes on through it. It starts at the last
// moment that was kept.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabChangedPayload } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { HeldState } from "../tasks/held.ts";
import type { TaskRecord } from "../tasks/record.ts";
import type { StateEvent, WorkState } from "../tasks/times.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { CrewmateCards, Decision } from "./crewmateCards.ts";
import type { CrewmateHolds, TabState } from "./crewmateHolds.ts";
import { type TaskFiles, whenThere, writeWhole } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

/** How often Crew keeps the moment, and looks at the tabs for what no event told. */
const LOOK_MS = 30_000;
/** Longer than this without a look is a gap. */
const GAP_MS = 60_000;

type Kept = {
  /** The last moment Crew saw its tabs. */
  seenAt?: number;
  /** The tasks this Mac writes of, by folder, with the state it wrote last. */
  tasks: Record<string, WorkState>;
};

export type CrewmateStates = {
  /** A task has started: its crewmate is on its first turn. */
  started(folder: string, at: number): void;
  tabChanged(change: Pick<AgentTabChangedPayload, "tab" | "changes">): void;
  /** Cards came, were answered or went. */
  cardsChanged(): void;
  /** What holds the crewmate changed. */
  holdChanged(folder: string): void;
  /** Whether this Mac has had the task's crewmate in a tab. */
  isHere(folder: string): boolean;
  /** Reads the tabs there are, and goes on doing so. */
  look(): Promise<void>;
  /** The task's states, with a gap that is not written yet. */
  of(folder: string): StateEvent[];
  stop(): void;
};

export type CrewmateStatesOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The app's machine-local state. */
  state: string;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => Pick<HostClient["agentTabs"], "list"> | undefined;
  cards: Pick<CrewmateCards, "open" | "decisions">;
  holds: Pick<CrewmateHolds, "of" | "seen">;
  /** A crewmate's tab says something else than before. */
  tabTold: (folder: string) => void;
  say: (words: string) => void;
  now?: () => number;
};

const stateOf = (tab: TabState, decides: boolean, held: HeldState | undefined): WorkState => {
  if (tab === "working") return "working";
  if (held === "paused") return "paused";
  if (tab === "needs-you" || decides) return "waiting";
  return tab === "idle" && (held === undefined || held === "pausing") ? "idle" : "stopped";
};

/** What a gap counts as: the wait for the Owner goes on through it as long as a card asks for a decision. */
export function acrossGap(decisions: readonly Decision[], from: number, to: number): StateEvent[] {
  const line = (at: number, state: WorkState): StateEvent => ({ at, kind: "state", state });
  const there = decisions.filter((each) => each.from < to && (each.to ?? to) > from);
  if (there.length === 0) return [line(from, "stopped")];
  const start = Math.max(from, Math.min(...there.map((each) => each.from)));
  const end = Math.min(to, Math.max(...there.map((each) => each.to ?? to)));
  return [...(start > from ? [line(from, "stopped")] : []), line(start, "waiting"), ...(end < to ? [line(end, "stopped")] : [])];
}

export function crewmateStates({ files, index, state, agentTabs, cards, holds, tabTold, say, now = Date.now }: CrewmateStatesOptions): CrewmateStates {
  const file = join(state, "work-states.json");
  const read = (): Kept => {
    try {
      return JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? '{"tasks":{}}') as Kept;
    } catch (error) {
      say(`the states kept of the tasks cannot be read: ${String(error)}`);
      return { tasks: {} };
    }
  };
  const kept = read();
  /** The tabs' states as last heard; empty until Crew has looked. */
  const tabs = new Map<string, TabState>();
  const keep = (): void => {
    try {
      writeWhole(file, `${JSON.stringify(kept)}\n`);
    } catch (error) {
      say(`the states of the tasks could not be kept: ${String(error)}`);
    }
  };

  const taskIn = (folder: string): TaskRecord | undefined => {
    const found = files.read(folder);
    return found.status === "ok" ? found.task : undefined;
  };
  /** One task's trouble does not keep the others from their lines. */
  const guarded = (folder: string, work: () => void): void => {
    try {
      work();
    } catch (error) {
      say(`the state of the task in ${folder} could not be kept: ${String(error)}`);
    }
  };
  const write = (folder: string, line: StateEvent): void => {
    if (kept.tasks[folder] === line.state) return;
    files.addEvent(folder, line);
    kept.tasks[folder] = line.state;
  };

  const isGap = (): boolean => kept.seenAt !== undefined && now() - kept.seenAt > GAP_MS;
  /** The gap up to now, if there is one, as the lines of a task that tell of it. */
  const gapOf = (folder: string): StateEvent[] => {
    const { seenAt = 0 } = kept;
    if (!isGap() || kept.tasks[folder] === undefined || kept.tasks[folder] === "paused") return [];
    const task = taskIn(folder);
    if (!task) return [];
    // A stop may come after a line and before the moment was kept.
    const from = Math.max(seenAt, files.states(folder).at(-1)?.at ?? 0);
    return from < now() ? acrossGap(cards.decisions(task), from, now()) : [];
  };
  /** Writes a gap down, and that Crew sees its tabs now. */
  const seeNow = (): void => {
    for (const folder of Object.keys(kept.tasks)) guarded(folder, () => gapOf(folder).forEach((line) => write(folder, line)));
    kept.seenAt = now();
  };

  const note = (folder: string, task: TaskRecord, tab: TabState): void =>
    write(folder, { at: now(), kind: "state", state: stateOf(tab, cards.open(task).some(({ decides }) => decides), holds.of(folder)?.state) });
  const put = (folder: string, task: TaskRecord, tab: TabState): void => {
    const before = tabs.get(folder);
    tabs.set(folder, tab);
    holds.seen(folder, tab);
    note(folder, task, tab);
    if (before !== tab) tabTold(folder);
  };
  const atWork = (): { folder: string; task: TaskRecord; agent: { tabId: string; sessionId: string | null } }[] =>
    index.list({ state: "active" }).tasks.flatMap((row) => {
      const folder = folderOfPath(row.path);
      const task = row.status === "ok" ? taskIn(folder) : undefined;
      if (task?.status !== "active" || !task.crewmate) return [];
      return [{ folder, task, agent: { tabId: task.crewmate.tabId, sessionId: task.crewmate.sessionId ?? null } }];
    });

  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const lookOnce = async (): Promise<void> => {
    const list = await agentTabs()?.list().catch(() => undefined);
    if (stopped) return;
    if (!list) {
      tabs.clear();
      return;
    }
    seeNow();
    const there = atWork();
    for (const folder of Object.keys(kept.tasks)) {
      if (there.some((each) => each.folder === folder)) continue;
      delete kept.tasks[folder];
      tabs.delete(folder);
    }
    for (const { folder, task, agent } of there) {
      const tab = tabOfAgent(agent, list);
      if (tab || kept.tasks[folder] !== undefined) guarded(folder, () => put(folder, task, tab?.state ?? "closed"));
    }
    keep();
  };
  let looking: Promise<void> | undefined;
  const look = (): Promise<void> => {
    clearTimeout(timer);
    return (looking ??= lookOnce()
      .catch((error: unknown) => say(`the states of the tasks could not be followed: ${String(error)}`))
      .finally(() => {
        looking = undefined;
        if (!stopped) timer = setTimeout(() => void look(), LOOK_MS);
      }));
  };

  return {
    started(folder, at) {
      seeNow();
      tabs.set(folder, "working");
      write(folder, { at, kind: "state", state: "working" });
      keep();
    },
    tabChanged({ tab, changes }) {
      const isBack = isGap();
      seeNow();
      for (const { folder, task, agent } of atWork()) {
        if (!tabOfAgent(agent, [tab])) continue;
        const heard = changes.includes("closed") ? "closed" : tab.state;
        // Its session goes on in another tab.
        if ((heard === "closed" || heard === "exited") && tab.tabId !== agent.tabId) continue;
        guarded(folder, () => put(folder, task, heard));
      }
      keep();
      // The event tells of one tab, and the others were not looked at since before the gap.
      if (isBack) void look();
    },
    cardsChanged() {
      // Without Pomade nobody knows what the crewmates do: the next look tells what the time counts as.
      if (tabs.size === 0) return;
      seeNow();
      for (const [folder, tab] of [...tabs]) {
        const task = taskIn(folder);
        if (task?.status === "active") guarded(folder, () => put(folder, task, tab));
      }
      keep();
    },
    holdChanged(folder) {
      const tab = tabs.get(folder);
      const task = tab && taskIn(folder);
      if (!tab || task?.status !== "active") return;
      seeNow();
      guarded(folder, () => note(folder, task, tab));
      keep();
    },
    isHere: (folder) => kept.tasks[folder] !== undefined,
    look,
    of: (folder) => [...files.states(folder), ...gapOf(folder)],
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
