// The sessions of every engine's crew, for the Agents app: each Group Leader's and each crewmate's, those at work, those
// that are over and the conversations before them. That app reads their transcripts in the crew's own agent folder and
// counts from them what each cost, so nothing of the cost is sent.
//
// A session is live while its own `claude` process runs. `provider/reports.ts` sends what changed, all of it again to an
// Agents app that started anew, and tries again when none answers.

import { realpathSync } from "node:fs";

import { cardKind } from "pomade-kit/cards";
import { type AppPage, type ProviderSession, WORKSPACE_PROJECT_ID } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { EngineCardTask } from "../../engine/contract.ts";
import { MATE_LANE, SESSION_OF_ROUTE_START } from "../../engine/sessionApi.ts";
import { CREW_AGENT, CREWMATE, GROUP_LEADER, mateScreen } from "../provider/facts.ts";
import { crewmateOf, groupLeaderOf } from "../provider/memberSessions.ts";
import { AGENTS_READY } from "../provider/ready.ts";
import { agentsReports, type ReportsPace } from "../provider/reports.ts";
import { fitting } from "../tabNames.ts";
import { AGENT_FOLDER_NAME } from "./agentFolder.ts";
import { type EngineCard, isOnStage } from "./cardShapes.ts";
import { ENDED_NEWS, PROGRAMS_NEWS, type RunningGroup, STARTED_NEWS } from "./engines.ts";

/** The manifest's tab kind of a session. */
const SESSION_TAB = "session";
const CARDS_NEWS = "inf:cards";
/** An engine tells of one step in several parts. */
const SETTLE_MS = 300;

type Live = NonNullable<ProviderSession["live"]>;

/** The page that opens a crewmate's session by its Claude id, whichever of its task's sessions it is. */
const sessionPage = (id: string, title: string, projectId: string): AppPage => ({
  tab: { key: `session-of:${id}`, kind: SESSION_TAB, title: title || CREWMATE.label, route: `${SESSION_OF_ROUTE_START}${encodeURIComponent(id)}`, projectId },
});

function realFolder(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

export type SessionReportsOptions = {
  running: () => readonly RunningGroup[];
  say: (words: string) => void;
  pace?: Partial<ReportsPace>;
};

export type SessionReports = {
  /** At each connection to Pomade, and with none while it is away. */
  connected: (host: Pick<HostClient, "apps" | "events"> | undefined) => Promise<void>;
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string, payload: unknown) => void;
  /** Who works in some group is another now. */
  look: () => void;
  stop: () => void;
};

/** One group's engine while it runs. */
type Followed = {
  each: RunningGroup;
  unhear: () => void;
  /** Each task as it was read last; one that changed is read again. */
  tasks: Map<string, EngineCardTask | undefined>;
  /** The lanes with an open card that asks the Owner. */
  asking: ReadonlySet<string>;
  /** Its sessions as they were read last. */
  last: ProviderSession[];
};

export function sessionReports({ running, say, pace }: SessionReportsOptions): SessionReports {
  let pomade: Pick<HostClient, "apps" | "events"> | undefined;
  let stopped = false;
  const groups = new Map<string, Followed>();
  /** The sessions of groups whose engine ended: none of them runs. */
  const ended = new Map<string, ProviderSession[]>();

  const liveOf = ({ each, asking }: Followed, id: string, lane: string, works: boolean): { live?: Live } => {
    const pids = each.pidsOf(id);
    if (pids.length === 0) return {};
    const state = works ? "working" : asking.has(lane) ? "needs-you" : "idle";
    // A Group Leader changes no folder.
    if (lane === MATE_LANE) return { live: { state, pids } };
    const { worktreeDir, repoDir } = each.engine.records.task(lane) ?? {};
    // Without a worktree it works in the project's folder itself.
    const folder = worktreeDir ?? repoDir;
    const cwd = folder === undefined ? undefined : realFolder(folder);
    return { live: { state, ...(cwd === undefined ? {} : { cwd }), pids } };
  };

  const factsOf = (group: Followed): ProviderSession[] => {
    const { each, tasks } = group;
    const { engine } = each;
    const groupId = each.group.id;
    const taskOf = (id: string): EngineCardTask | undefined => {
      if (!tasks.has(id)) tasks.set(id, engine.cards.taskOf(id));
      return tasks.get(id);
    };
    const mateWorks = engine.sessions.mate.live().busy;
    return engine.sessions.all().flatMap(({ id, lane, past }): ProviderSession[] => {
      if (lane === MATE_LANE) return [{ id, member: groupLeaderOf(groupId), role: GROUP_LEADER, place: { group: groupId }, page: mateScreen(groupId), ...liveOf(group, id, lane, mateWorks && !past) }];
      const task = taskOf(lane);
      if (!task) return [];
      const title = fitting(task.title);
      const projectId = task.project === undefined ? undefined : each.projectOf(task.project);
      return [
        {
          id,
          member: crewmateOf(lane),
          role: CREWMATE,
          task: { id: lane, label: task.key, ...(title === "" ? {} : { title }), closed: task.closed },
          place: projectId === undefined ? { group: groupId } : { project: projectId },
          page: sessionPage(id, title, projectId ?? WORKSPACE_PROJECT_ID),
          ...liveOf(group, id, lane, task.works),
        },
      ];
    });
  };

  /** An engine in the middle of its end may answer no more. */
  const readOf = (group: Followed): ProviderSession[] => {
    try {
      return (group.last = factsOf(group));
    } catch (error) {
      say(`${group.each.group.name}: its sessions were not read: ${String(error)}`);
      return group.last;
    }
  };

  const reports = agentsReports({
    host: () => pomade,
    agent: { ...CREW_AGENT, folder: AGENT_FOLDER_NAME },
    facts: () => [...[...groups.values()].flatMap(readOf), ...[...ended.values()].flat()],
    say,
    pace: { settleMs: SETTLE_MS, ...pace },
  });

  /** Reads which lanes ask, then reports. */
  const lookAtCards = async (group: Followed): Promise<void> => {
    try {
      const cards = (await group.each.engine.ask("inf:cards:list", [])) as EngineCard[];
      group.asking = new Set(cards.filter((card) => isOnStage(card) && !card.ended && cardKind(card) !== "note").map(({ author, taskId }) => (author === "firstmate" || taskId === undefined ? MATE_LANE : taskId)));
    } catch (error) {
      say(`${group.each.group.name}: who waits for the Owner was not read: ${String(error)}`);
    }
    reports.look();
  };

  const unfollow = (groupId: string): void => {
    const group = groups.get(groupId);
    if (!group) return;
    group.unhear();
    groups.delete(groupId);
  };
  const follow = (groupId: string): void => {
    unfollow(groupId);
    const each = running().find(({ group }) => group.id === groupId);
    if (!each) return;
    const group: Followed = { each, unhear: () => {}, tasks: new Map(), asking: new Set(), last: [] };
    group.unhear = each.engine.records.onChange(({ tasks, removed, all }) => {
      if (all) group.tasks.clear();
      for (const id of [...tasks, ...removed]) group.tasks.delete(id);
      reports.look();
    });
    groups.set(groupId, group);
    ended.delete(groupId);
    void lookAtCards(group);
  };

  return {
    async connected(host) {
      pomade = host;
      if (!host) return;
      reports.all();
      await host.events.subscribe(AGENTS_READY, () => reports.all());
    },
    heard(groupId, channel) {
      if (stopped) return;
      if (channel === STARTED_NEWS) return follow(groupId);
      const group = groups.get(groupId);
      if (!group) return;
      if (channel === ENDED_NEWS) {
        unfollow(groupId);
        // Its engine answers nothing more: what was read of its sessions last stays, and none runs.
        ended.set(groupId, group.last.map(({ live: _live, ...session }) => session));
      } else if (channel === CARDS_NEWS) return void lookAtCards(group);
      else if (channel !== PROGRAMS_NEWS) return;
      reports.look();
    },
    look: () => reports.look(),
    stop() {
      stopped = true;
      for (const id of [...groups.keys()]) unfollow(id);
      reports.stop();
    },
  };
}
