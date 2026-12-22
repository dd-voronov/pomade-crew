// Ends a crewmate: its session is ended and its tab closed, through Pomade's `agentTabs.close`, which never closes a tab
// Crew did not open and never drops the Owner's unsent text. A crewmate that cannot be ended stays, and the answer says why.
//
// `end` ends no agent on a turn, or at a prompt: a landing or a settled task waits until its work is over. `stop` is the
// Owner's and the first mate's Stop: it cuts the turn short first, with `agentTabs.interrupt`.

import type { AgentTabCloseRefusal, AgentTabInfo } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { StaysWhy, StopStaysWhy } from "../tasks/stays.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { CrewmateTabs } from "./crewmateTabs.ts";
import type { CrewmateTurns } from "./crewmateTurns.ts";

export type Ended<Why = StaysWhy> =
  /** `already`: no tab held it when it was asked for. */
  | { ended: true; already: boolean }
  | { ended: false; why: Why; tabTitle: string };

/** `cut`: a turn of its was cut short, also when its session then stayed. */
export type Stopped = Ended<StopStaysWhy> & { cut: boolean };

export type EndCrewmate = (task: TaskRecord) => Promise<Ended>;
export type StopCrewmate = (task: TaskRecord) => Promise<Stopped>;

type PomadeTabs = Pick<HostClient["agentTabs"], "list" | "close" | "interrupt">;

export type EndCrewmateOptions = {
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => PomadeTabs | undefined;
  crewmates: Pick<CrewmateTabs, "followAll">;
  turns: Pick<CrewmateTurns, "ending">;
  /** The tabs Crew closes itself: their agents' ends are no news. */
  closing: Set<string>;
  say: (words: string) => void;
};

/** A turn may begin between the interrupt and the close: a message that was on its way starts one. */
const STOP_TRIES = 2;

type Closed<Why> = { closed: true } | { closed: false; reason: Why | "unknown-tab" };
/** Why Pomade's close leaves a tab there is. */
type Refusal = Exclude<AgentTabCloseRefusal, "unknown-tab">;

export function crewmateEnds({ agentTabs, crewmates, turns, closing, say }: EndCrewmateOptions): { end: EndCrewmate; stop: StopCrewmate } {
  const closeTabOf = async <Why>(task: TaskRecord, close: (pomade: PomadeTabs, tabId: string) => Promise<Closed<Why>>): Promise<Ended<Why | StaysWhy>> => {
    const pomade = agentTabs();
    if (!pomade) return { ended: false, why: "no-pomade", tabTitle: "" };
    let tab: AgentTabInfo | undefined;
    try {
      const tabs = await pomade.list();
      // Its session is what brings it back, so it is on the record before the tab goes.
      crewmates.followAll(tabs);
      const { tabId, sessionId } = task.crewmate ?? { tabId: null };
      tab = tabOfAgent({ tabId, sessionId: sessionId ?? null }, tabs);
      if (!tab) return { ended: true, already: true };
      closing.add(tab.tabId);
      const closed = await close(pomade, tab.tabId);
      if (!closed.closed) closing.delete(tab.tabId);
      if (closed.closed || closed.reason === "unknown-tab") return { ended: true, already: false };
      return { ended: false, why: closed.reason as Why, tabTitle: tab.title };
    } catch (error) {
      if (tab) closing.delete(tab.tabId);
      const why = !(error instanceof HostError) ? "no-pomade" : error.code === "not-ready" ? "not-ready" : "failed";
      say(`the crewmate of ${task.key} was not ended: ${String(error)}`);
      return { ended: false, why, tabTitle: tab?.title ?? "" };
    }
  };

  const whileEnding = async <Why>(task: TaskRecord, close: () => Promise<Ended<Why | StaysWhy>>): Promise<Ended<Why | StaysWhy>> => {
    let made: Ended<Why | StaysWhy> | undefined;
    await turns.ending(taskFolderOf(task), async () => {
      made = await close();
      return made.ended;
    });
    return made ?? { ended: false, why: "failed", tabTitle: "" };
  };

  /** Ends the turn there is, then the session. Why nothing was interrupted is not asked: the close says what stands in the way. */
  const cutAndClose = async (task: TaskRecord, pomade: PomadeTabs, tabId: string, cut: () => void): Promise<Closed<Refusal | "background">> => {
    for (let left = STOP_TRIES - 1; ; left -= 1) {
      const said = await pomade.interrupt(tabId).catch((error: unknown) => {
        say(`the turn of ${task.key} was not interrupted: ${String(error)}`);
        return undefined;
      });
      if (said?.interrupted) cut();
      const closed = await closeStopped(pomade, tabId);
      if (closed.closed || (closed.reason !== "working" && closed.reason !== "needs-you")) return closed;
      const isAtRest = said !== undefined && (said.interrupted || said.reason === "idle");
      if (!isAtRest) return closed;
      // At rest and busy all the same: its state tells a new turn from what the last one left running.
      const now = (await pomade.list()).find((tab) => tab.tabId === tabId)?.state;
      if (closed.reason === "working" && now === "idle") return { closed: false, reason: "background" };
      if (left === 0) return closed;
    }
  };

  return {
    end: (task) => whileEnding(task, () => closeTabOf<Refusal>(task, (pomade, tabId) => pomade.close(tabId))),
    async stop(task) {
      let cut = false;
      const made = await whileEnding(task, () => closeTabOf<Refusal | "background">(task, (pomade, tabId) => cutAndClose(task, pomade, tabId, () => (cut = true))));
      return { ...made, cut };
    },
  };
}

/**
 * Closes the tab of an agent whose turn is over. The one place of Stop where what the turn left running in the background
 * would be ended with it; until Pomade's `close` can do that, it refuses such an agent as `working`.
 */
const closeStopped = (pomade: PomadeTabs, tabId: string) => pomade.close(tabId);
