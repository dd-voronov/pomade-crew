// Pauses crewmates, stops them and sends them on. Pause is a message: the crewmate finishes the step it is on and ends
// its turn. Stop ends the session. Whatever holds a crewmate (`crewmateHolds.ts`), it goes on when somebody says so:
// with Continue, or with the Owner's own words to one that is paused or was cut off. After a restart of Pomade nobody
// goes on unasked: those that were at work then are cut off.

import type { AgentTabExitedPayload, AgentTabInfo, ProjectListResult } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { ContinueAllAnswer, ContinueAnswer, NotRead, PauseAnswer, StopAnswer } from "../tasks/api.ts";
import { MESSAGE_WAIT_WORDS, STAYS_WORDS } from "../tasks/deliveryWords.ts";
import { type Held, isQuiet } from "../tasks/held.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { continueText, pauseText, STEER_REFUSALS as REFUSALS } from "../tasks/steerTexts.ts";
import type { BringBack } from "./bringBack.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { CrewmateHolds, Hold } from "./crewmateHolds.ts";
import type { CrewmateStates } from "./crewmateStates.ts";
import type { CrewmateTurns } from "./crewmateTurns.ts";
import type { EndCrewmate } from "./endCrewmate.ts";
import type { KeptTexts } from "./keptTexts.ts";
import type { OwnTask } from "./ownTasks.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

/** What is answered of a task that was read. */
type Of<Answer> = Exclude<Answer, NotRead>;
type Refused = { status: "refused"; refusal: string };

export type SteerCrewmates = {
  /** What holds the crewmate, for whoever reads its task. */
  heldOf(folder: string): Held | undefined;
  /** `from` is the tab of the agent that asks; undefined for the Owner. */
  pause(own: OwnTask, from?: string): Promise<Of<PauseAnswer>>;
  stop(own: OwnTask, from?: string): Promise<Of<StopAnswer>>;
  sendOn(own: OwnTask, from?: string): Promise<Of<ContinueAnswer>>;
  /** Sends on those that were cut off, in the projects of a group, its sub-groups included, or in all. */
  sendAllOn(group?: string, from?: string): Promise<ContinueAllAnswer>;
  /**
   * The Owner has words for the crewmate, and gives them right after this. One that is paused or was cut off goes on
   * with them; the text there is goes first.
   */
  ownersWords(folder: string): string | undefined;
  /** The crewmate goes on by Crew's own doing. */
  release(folder: string): void;
  /** Its task closed. */
  forget(folder: string): void;
  /** A hold changed, as `crewmateHolds` tells it. */
  holdChanged(folder: string, hold: Hold | undefined): void;
  /** A tab joined Pomade's list. */
  tabOpened(tab: AgentTabInfo): void;
  /** An agent's process ended. */
  tabExited(exit: AgentTabExitedPayload): void;
  /** Crew is connected to this run of Pomade. Told before anything is read of its tabs. */
  pomadeRuns(startId: string): void;
};

export type SteerCrewmatesOptions = {
  files: TaskFiles;
  index: TaskIndex;
  holds: CrewmateHolds;
  turns: Pick<CrewmateTurns, "underWay" | "sentOn" | "isEnding">;
  states: Pick<CrewmateStates, "holdChanged" | "isHere">;
  /** The texts of a pause and of a Continue, by the task's folder; the crewmate's other texts wait for them. */
  steers: Pick<KeptTexts, "deliver" | "drop" | "of" | "settled">;
  /** The crewmate's other texts may go now. */
  tryTexts: () => void;
  bringBack: BringBack;
  end: EndCrewmate;
  /** The tabs Crew closes itself. */
  closing: Set<string>;
  isLanding: (folder: string) => boolean;
  /** Pomade; undefined while it is away. */
  host: () => { agentTabs: Pick<HostClient["agentTabs"], "list">; project: Pick<HostClient["project"], "list"> } | undefined;
  /** A task is not what it was for whoever shows it. */
  taskChanged: (folder: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long an answer waits for the first try to tell the crewmate. */
  firstTryMs?: number;
};

const refuse = (refusal: string): Refused => ({ status: "refused", refusal });

export function steerCrewmates(options: SteerCrewmatesOptions): SteerCrewmates {
  const { files, index, holds, turns, states, steers, tryTexts, bringBack, end, closing, isLanding, host, taskChanged, say, now = Date.now, firstTryMs = 5000 } = options;

  const atWork = (): OwnTask[] =>
    index.list({ state: "active" }).tasks.flatMap((row) => {
      const folder = folderOfPath(row.path);
      const read = row.status === "ok" ? files.read(folder) : undefined;
      return read?.status === "ok" && read.task.status === "active" && read.task.crewmate ? [{ folder, task: read.task }] : [];
    });
  const note = (folder: string, kind: "paused" | "continued" | "stopped" | "broken" | "cut-off", from?: string): void =>
    files.addEvent(folder, { at: now(), kind, ...(from !== undefined ? { from } : {}) });

  /** Why the text on its way to the crewmate has not reached it. */
  const waitsOf = (folder: string): { waits?: string } => {
    const delivery = steers.of(folder);
    return delivery?.status === "waiting" ? { waits: MESSAGE_WAIT_WORDS[delivery.why] } : {};
  };
  const firstTry = (folder: string): Promise<void> => {
    let timer: NodeJS.Timeout | undefined;
    const over = new Promise<void>((done) => {
      timer = setTimeout(done, firstTryMs);
    });
    return Promise.race([steers.settled(folder), over]).finally(() => clearTimeout(timer));
  };
  const heldOf = (folder: string): Held | undefined => {
    const hold = holds.of(folder);
    return hold && { state: hold.state, since: hold.since, ...(hold.state === "pausing" ? waitsOf(folder) : {}) };
  };

  /** Nobody can be steered now, or not this one. */
  const hindrance = ({ folder, task }: OwnTask): Refused | undefined => {
    if (task.status !== "active" || !task.crewmate) return refuse(REFUSALS.noCrewmate(task, task.status));
    return isLanding(folder) ? refuse(REFUSALS.landing(task)) : undefined;
  };
  const tabOf = async ({ crewmate }: TaskRecord) => {
    const tabs = await host()?.agentTabs.list().catch(() => undefined);
    return tabs && { tab: crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, tabs) };
  };

  const letGo = (folder: string): void => {
    const hold = holds.of(folder);
    if (!hold) return;
    turns.sentOn(folder, hold.state === "pausing");
    holds.release(folder);
  };

  const cutOff = ({ folder }: OwnTask): void => {
    const hold = holds.of(folder);
    // The pause it was told of holds: only its last turn did not come to its end.
    if (hold?.state === "pausing") holds.put(folder, "paused", true);
    if (hold) return;
    const on = turns.underWay(folder);
    if (on === undefined) return;
    note(folder, "cut-off");
    holds.put(folder, "cut-off", on === "turn");
  };

  const goOn = async (own: OwnTask, from: string | undefined): Promise<Of<ContinueAnswer>> => {
    const { folder, task } = own;
    const problem = hindrance(own);
    if (problem) return problem;
    const seen = await tabOf(task);
    if (!seen) return refuse(REFUSALS.noPomade);
    const hold = holds.of(folder);
    const runs = seen.tab !== undefined && seen.tab.state !== "exited";
    if (!hold && runs) return refuse(seen.tab?.state === "idle" ? REFUSALS.idle(task) : REFUSALS.working(task));
    // Kept before the session is opened again: whatever else waits for the crewmate comes after it.
    steers.drop(folder);
    steers.deliver(folder, continueText(task, hold));
    const back = runs ? { ok: true as const } : await bringBack(task);
    if (!back.ok) {
      steers.drop(folder);
      return refuse(REFUSALS.notBack(task, back.reason));
    }
    note(folder, "continued", from);
    letGo(folder);
    await firstTry(folder);
    return { status: "sent-on", key: task.key, ...waitsOf(folder) };
  };
  /** A second call for a crewmate on its way gets the answer of the first. */
  const going = new Map<string, Promise<Of<ContinueAnswer>>>();
  const sendOn: SteerCrewmates["sendOn"] = (own, from) => {
    const { folder } = own;
    const under = going.get(folder) ?? goOn(own, from).finally(() => going.delete(folder));
    going.set(folder, under);
    return under;
  };

  return {
    heldOf,
    async pause(own, from) {
      const { folder, task } = own;
      const problem = hindrance(own);
      if (problem) return problem;
      const seen = await tabOf(task);
      if (!seen) return refuse(REFUSALS.noPomade);
      const { tab } = seen;
      const before = holds.of(folder)?.state;
      if (before !== "pausing" && before !== "paused") {
        if (before !== undefined || !tab || tab.state === "exited") return refuse(REFUSALS.notRunning(task));
        steers.drop(folder);
        note(folder, "paused", from);
        // With no turn there is no step to finish, and nothing to tell it.
        holds.put(folder, tab.state === "idle" ? "paused" : "pausing");
        await firstTry(folder);
      }
      const held = heldOf(folder);
      return held?.state === "pausing" ? { status: "pausing", key: task.key, ...waitsOf(folder) } : { status: "paused", key: task.key };
    },
    async stop({ folder, task }, from) {
      if (task.status !== "active" || !task.crewmate) return refuse(`Nothing was stopped. Task ${task.key} is ${task.status} and has no crewmate at work.`);
      const ended = await end(task);
      if (!ended.ended) return refuse(`The crewmate of ${task.key} was not stopped. ${STAYS_WORDS[ended.why](ended.tabTitle, task.key)}`);
      if (!ended.already) note(folder, "stopped", from);
      holds.put(folder, "stopped", holds.of(folder)?.cut);
      return { status: "stopped", key: task.key, already: ended.already };
    },
    sendOn,
    async sendAllOn(group, from) {
      let projects: ReadonlySet<string> | undefined;
      if (group !== undefined) {
        const all = await host()?.project.list().catch(() => undefined);
        if (!all) return refuse(REFUSALS.noPomade);
        const named = groupsNamed(all, group);
        const [only] = named;
        if (!only) return refuse(REFUSALS.noGroup(group));
        if (named.length > 1) return refuse(REFUSALS.severalGroups(group, named.map(({ id }) => id)));
        projects = projectsOf(all, only.id);
      }
      const cut = atWork().filter(({ folder, task }) => holds.of(folder)?.state === "cut-off" && (projects?.has(task.projectId) ?? true));
      const answers = await Promise.all(cut.map(async (own) => ({ key: own.task.key, answer: await sendOn(own, from) })));
      return {
        status: "done",
        sentOn: answers.flatMap(({ key, answer }) => (answer.status === "sent-on" ? [key] : [])),
        left: answers.flatMap(({ key, answer }) => (answer.status === "refused" ? [{ key, reason: answer.refusal }] : [])),
      };
    },
    ownersWords(folder) {
      const hold = holds.of(folder);
      const read = files.read(folder);
      if (!hold || !isQuiet(hold.state) || read.status !== "ok" || isLanding(folder)) return undefined;
      const { task } = read;
      steers.drop(folder);
      note(folder, "continued");
      letGo(folder);
      void bringBack(task)
        .then((back) => {
          // It is still where it was; the words wait for it.
          if (!back.ok && !holds.of(folder)) holds.put(folder, hold.state, hold.cut);
        })
        .catch((error: unknown) => say(`the crewmate of ${task.key} was not brought back: ${String(error)}`));
      return hold.cut || hold.state === "cut-off" ? continueText(task, hold) : undefined;
    },
    release(folder) {
      if (holds.of(folder)) steers.drop(folder);
      letGo(folder);
    },
    forget(folder) {
      steers.drop(folder);
      holds.release(folder);
    },
    holdChanged(folder, hold) {
      if (hold?.state === "pausing") {
        // It may be there already: the crewmate then is on the turn this text began.
        const read = steers.of(folder) === null ? files.read(folder) : undefined;
        if (read?.status === "ok") steers.deliver(folder, pauseText(read.task));
      } else if (hold && steers.of(folder)?.status === "waiting") {
        // Nobody is on a turn any more, so there is nothing to tell.
        steers.drop(folder);
      }
      states.holdChanged(folder);
      taskChanged(folder);
      if (!hold) tryTexts();
    },
    tabOpened(tab) {
      for (const { folder, task } of atWork()) {
        const { crewmate } = task;
        const state = holds.of(folder)?.state;
        // Its session is open again, by hand or by Crew: it is neither stopped nor broken any more.
        if ((state === "stopped" || state === "broken") && crewmate && tab.state !== "exited" && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, [tab])) letGo(folder);
      }
    },
    tabExited({ tabId, sessionId, reason }) {
      if (closing.delete(tabId)) return;
      for (const own of atWork()) {
        const { folder, task } = own;
        const { crewmate } = task;
        // Another conversation in its tab is not the crewmate.
        if (crewmate?.tabId !== tabId || (sessionId !== null && crewmate.sessionId !== undefined && crewmate.sessionId !== sessionId)) continue;
        if (turns.isEnding(folder)) continue;
        if (reason === "quit") {
          cutOff(own);
          continue;
        }
        const state = reason === "crash" ? "broken" : "stopped";
        note(folder, state);
        holds.put(folder, state, turns.underWay(folder) === "turn");
      }
    },
    pomadeRuns(startId) {
      if (!holds.isNewRun(startId)) return;
      for (const own of atWork()) if (states.isHere(own.folder)) cutOff(own);
    },
  };
}

type Groups = ProjectListResult["groups"];

/** The group with this id, else those with this name. */
function groupsNamed({ groups }: ProjectListResult, name: string): Groups {
  const byId = groups.filter(({ id }) => id === name);
  return byId.length > 0 ? byId : groups.filter((group) => group.name.toLowerCase() === name.trim().toLowerCase());
}

/** The projects of a group and of the groups in it. */
function projectsOf({ groups, projects }: ProjectListResult, id: string): Set<string> {
  const within = new Set([id]);
  // A group is listed after the one it is in.
  for (const group of groups) if (group.parentId !== null && within.has(group.parentId)) within.add(group.id);
  return new Set(projects.flatMap((project) => (project.groupId !== null && within.has(project.groupId) ? [project.id] : [])));
}
