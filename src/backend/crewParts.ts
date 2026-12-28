// Everything the backend makes of the tasks folder beside its API, put together in one place: who the crewmates
// are and where, the texts on their way, their turns, their merge cards and the landings of those, and the starts.
// The parts know each other here and nowhere else.

import { join } from "node:path";

import { cardPaths } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";
import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import type { CardsChanged } from "../cards/api.ts";
import type { TaskRow } from "../tasks/api.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { type TaskTimes, taskTimes } from "../tasks/times.ts";
import { type BringBack, bringBack } from "./bringBack.ts";
import { ownerOfProject } from "./caller.ts";
import { type CardTasks, changeOf } from "./cardService.ts";
import { type CrewmateCalls, crewmateCalls } from "./crewmateCalls.ts";
import { crewmateCards } from "./crewmateCards.ts";
import { type CrewmateCosts, crewmateCosts } from "./crewmateCosts.ts";
import { limitSetting } from "./engine/limits.ts";
import { type CrewmateHolds, crewmateHolds } from "./crewmateHolds.ts";
import { type CrewmateStates, crewmateStates } from "./crewmateStates.ts";
import { type CrewmateTabs, crewmateTabs } from "./crewmateTabs.ts";
import { type CrewmateTurns, crewmateTurns } from "./crewmateTurns.ts";
import type { CardStore } from "./emitCard.ts";
import { afterClose } from "./closeTask.ts";
import { directionCallers } from "./directionCallers.ts";
import { type DirectionDelivery, directionDelivery } from "./directionDelivery.ts";
import { type DirectionMerges, directionMerges } from "./directionMerges.ts";
import { directionMergesShown } from "./directionMergesShown.ts";
import { readSettings } from "./crewFolder.ts";
import { directionLists } from "./directionLists.ts";
import { directionService } from "./directionService.ts";
import { directionSources, ownersWordsIn } from "./directionSources.ts";
import { groupLeaderDirections } from "./groupLeaderDirections.ts";
import { crewmateEnds } from "./endCrewmate.ts";
import { type GroupLeaderCalls, groupLeaderCalls } from "./groupLeaderCalls.ts";
import type { Git } from "./git.ts";
import { type KeptTexts, keptTexts, type KeptTextsOptions } from "./keptTexts.ts";
import { type BeforeMergeCard, branchOf, mergeAfter, type MergeCards, mergeCards } from "./mergeCards.ts";
import { taskOfCaller } from "./ownTasks.ts";
import type { PullRequests } from "./pullRequests.ts";
import { type QueuedStarts, queuedStarts } from "./queuedStarts.ts";
import { type SettleTask, settleTask } from "./settleTask.ts";
import { crewmateStarts, type Starts } from "./startCrewmate.ts";
import { taskEdits } from "./taskEdits.ts";
import { type SteerCrewmates, steerCrewmates } from "./steerCrewmates.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { type BeforeMerge, type TaskLandings, taskLandings } from "./taskLandings.ts";
import { isOpen, taskOfId } from "./taskWaits.ts";
import { crewmateTitle, mateTitle, type TabNames, tabNames } from "./tabNames.ts";
import { tabOfAgent } from "./cardAgents.ts";
import { groupDocuments } from "./groupDocuments.ts";
import { mateCards } from "./mates/mateCards.ts";
import { mateSettings } from "./mateSettings.ts";
import { type NewProjects, newProjects } from "./newProjects.ts";
import { mateFacts } from "./mates/mateFacts.ts";
import { type Mates, mates as groupMates } from "./mates/mates.ts";
import { type Shelf, shelf } from "./mates/shelf.ts";
import type { RunSummary } from "./mates/summaryRun.ts";
import { accessOf } from "./projectAccess.ts";
import { whoCalls, type WhoCalls } from "./whoCalls.ts";
import { groupNews } from "./groupNews.ts";
import { type Groups, groupsOf } from "./groups.ts";
import { sessionFacts } from "./provider/facts.ts";
import { crewmateOf, groupLeaderOf, memberSessions } from "./provider/memberSessions.ts";
import { agentsReports, type Reports, type ReportsPace } from "./provider/reports.ts";

export type CrewPartsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  store: CardStore;
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Git;
  /** Pomade; undefined while it is away. */
  host: () => HostClient | undefined;
  changed: (change: CardsChanged) => void;
  /** A task closed. */
  closed: () => void;
  /** A project went to another group, or the groups are not what they were. */
  groupsChanged?: () => void;
  /** What the screen shows of a group's leader is not what it was. */
  matesChanged?: () => void;
  /** How long news for a Group Leader waits for more of it. */
  gatherMs?: number;
  /** How long a merge under a direction is waited for before its call is answered. */
  landWaitMs?: number;
  /** Makes the summaries of Group Leaders' conversations that ended; without it there are none. */
  summarize?: RunSummary;
  /** How long an agent that was held or cut off works before it counts as going on (`lastingWork.ts`). */
  workLastsMs?: number;
  /** When the Agents app is told of the crew's sessions, and when again (`provider/reports.ts`). */
  reportsPace?: Partial<ReportsPace>;
  /** A standing direction was changed by a call. */
  directionsChanged?: () => void;
  /** The task in a folder is not what it was, beyond what its files say. */
  taskChanged?: (folder: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** Steps of their own around a merge card and its landing; without them there is nothing to do there. */
  beforeMergeCard?: BeforeMergeCard;
  beforeMerge?: BeforeMerge;
  /** GitHub, for the tasks that are delivered as pull requests; without it there are none. */
  pullRequests?: PullRequests;
};

export type CrewParts = {
  crewmates: CrewmateTabs;
  /** The texts that pause a crewmate or send it on; its other texts, `messages`, wait for them. */
  steers: KeptTexts;
  messages: KeptTexts;
  news: KeptTexts;
  /** The groups' leaders: their sessions, and all that goes to them. */
  mates: Mates;
  /** Their conversations that ended. */
  shelf: Shelf;
  /** Gives the tabs of both their titles again. */
  names: TabNames;
  /** Who makes a call on tasks. */
  callers: WhoCalls;
  /** The Owner did something in a group, by its id; in none for null, in all of them for undefined. */
  ownerActed: (groupId: string | null | undefined) => void;
  groups: Groups;
  /** Tells the Agents app of the crew's sessions. */
  reports: Reports;
  /** The top-level group whose work a task is; null for none. */
  groupOfTask: (row: TaskRow) => string | null;
  turns: CrewmateTurns;
  states: CrewmateStates;
  /** The task's times as they are now; null for one nobody has started. */
  timesOf: (task: TaskRecord) => TaskTimes | null;
  mergeCards: MergeCards;
  landings: TaskLandings;
  steering: SteerCrewmates;
  holds: CrewmateHolds;
  starts: Starts;
  crewmateCalls: CrewmateCalls;
  groupLeaderCalls: GroupLeaderCalls;
  queued: QueuedStarts;
  /** Gives the crewmates their standing directions. */
  directions: DirectionDelivery;
  /** The API of the standing directions. */
  directionMethods: Record<string, ApiHandler>;
  /** The API of the settings a Group Leader changes. */
  settingMethods: Record<string, ApiHandler>;
  /** The projects Group Leaders ask for, and the Owner's presses that create them. */
  newProjects: NewProjects;
  /** What the cards' API asks of tasks. */
  cardTasks: CardTasks;
  /** Whether the task of this id has closed, or is gone. */
  taskClosed: (id: string) => boolean;
  stop: () => void;
};

export function crewParts(options: CrewPartsOptions): CrewParts {
  const { files, index, store, state, workspace, git, host, changed, closed, say, beforeMergeCard, beforeMerge, pullRequests, groupsChanged = () => {}, matesChanged = () => {}, gatherMs, landWaitMs, summarize, workLastsMs, reportsPace, directionsChanged = () => {}, taskChanged = () => {}, now = Date.now } = options;
  const agentTabs = (): HostClient["agentTabs"] | undefined => host()?.agentTabs;
  const sessions = memberSessions({ state, say });
  const crewmates = crewmateTabs({ files, index, sessions, now });
  const kept = (folder: string, what: string, agentOf: CrewmateTabs["agentOf"], more: Partial<Pick<KeptTextsOptions, "held" | "changed" | "carry">> = {}): KeptTexts =>
    keptTexts({ folder: join(state, folder), what, agentOf, agentTabs, changed: () => {}, say, now, ...more });
  const holds = crewmateHolds({ state, changed: (folder, hold) => steering.holdChanged(folder, hold), say, now, ...(workLastsMs !== undefined ? { workLastsMs } : {}) });
  const isSteered = (folder: string): boolean => steers.of(folder)?.status === "waiting";
  const carry: DirectionDelivery["carry"] = (folder, text) => directions.carry(folder, text);
  const steers: KeptTexts = kept("steers", "The text", crewmates.agentOf, {
    carry,
    changed(folder) {
      taskChanged(folder);
      if (!isSteered(folder)) messages.tryAll();
    },
  });
  const messages = kept("messages", "The message", crewmates.agentOf, { carry, held: (folder) => holds.of(folder) !== undefined || isSteered(folder) || steering.isStopping(folder) });
  const news = kept("news", "The news", crewmates.starterOf);
  /** News of a task goes to the agent that started it; a Group Leader's goes with its next turn, and `wakes` it for one or not. */
  const newsTo = (wakes: boolean): Pick<KeptTexts, "deliver"> => ({
    deliver(folder, text, once) {
      const read = files.read(folder);
      const groupId = read.status === "ok" ? read.task.startedBy?.mateOf : undefined;
      if (groupId === undefined) news.deliver(folder, text, once);
      else mates.news(groupId, text, { wakes, ...(once !== undefined ? { once: `${folder} ${once}` } : {}) });
    },
  });
  const wakingNews = newsTo(true);
  const quietNews = newsTo(false);
  const cards = crewmateCards(store);
  const states = crewmateStates({ files, index, state, agentTabs, cards, holds, tabTold: taskChanged, say, now });
  const turns = crewmateTurns({
    files,
    index,
    state,
    agentTabs,
    openCards: cards.open,
    holds,
    messages: { deliver: messages.deliver, of: (folder) => (isSteered(folder) ? steers.of(folder) : messages.of(folder)) },
    news: wakingNews,
    // A turn may end with a commit the crewmate's merge card does not show.
    turnEnded(folder) {
      void merge.follow(folder).catch((error: unknown) => say(`the merge cards of ${folder} were not looked at: ${String(error)}`));
      void costs.turnEnded(folder);
    },
    say,
    now,
  });
  const merge = mergeCards({ files, index, store, workspace, git, isLanding: (folder) => landings.isLanding(folder), messages, changed, say, now, ...(beforeMergeCard ? { beforeMergeCard } : {}), ...(pullRequests ? { pullRequests } : {}) });
  const closing = new Set<string>();
  const { end, stop: stopNow } = crewmateEnds({ agentTabs, crewmates, turns, closing, say });
  const open = bringBack({ host, opening: (task) => directions.opening(task), say });
  const back: BringBack = (task) => (task.inFolder ? starts.intoFolder(task, () => open(task)) : open(task));
  /** What a closed task held back can start: its folder is free, and nobody waits on it any more. */
  const taskClosed = (): void => {
    closed();
    queued.sweep();
    void starts.startQueued();
  };
  const forget = (folder: string): void => {
    starts.unqueue(folder);
    turns.forget(folder);
    steering.forget(folder);
    directions.forget(folder);
    costs.forget(folder);
  };
  const mergesToShow = directionMergesShown({ state, say });
  const landings: TaskLandings = taskLandings({
    files,
    index,
    state,
    workspace,
    store,
    git,
    host,
    mergeCards: merge,
    end,
    bringBack: back,
    goesOn: (folder) => steering.release(folder),
    forget,
    messages,
    news: quietNews,
    mateNews: wakingNews,
    ...(landWaitMs !== undefined ? { landWaitMs } : {}),
    underRefusal: (task, under) => underDirections.refusal(task, under),
    mergedUnder: ({ id, key, title }, { groupId, text }) => mergesToShow.add(groupId, { taskId: id, key, title, direction: text }),
    isSettling: (folder) => isSettling(folder),
    closed: taskClosed,
    changed,
    say,
    now,
    ...(beforeMerge ? { beforeMerge } : {}),
    ...(pullRequests ? { pullRequests } : {}),
  });
  const steering: SteerCrewmates = steerCrewmates({
    files,
    index,
    holds,
    turns,
    states,
    steers,
    tryTexts: messages.tryAll,
    bringBack: back,
    stopNow,
    closing,
    isLanding: landings.isLanding,
    host,
    taskChanged,
    say,
    now,
  });
  const costs: CrewmateCosts = crewmateCosts({
    state,
    files,
    store,
    host,
    steering,
    isLanding: landings.isLanding,
    taskOf(id) {
      const task = taskOfId(files, index, id);
      return task && { folder: taskFolderOf(task), task };
    },
    limit: limitSetting(workspace, "taskCostLimit", say),
    changed,
    say,
    now,
  });
  const isSettling = (folder: string): boolean => settling.isSettling(folder);
  const starts: Starts = crewmateStarts({ files, index, state, workspace, git, host, started: states.started, isSettling, directionsFor: (task) => directions.forBrief(task), queueChanged: taskChanged, notStarted: (folder, text) => wakingNews.deliver(folder, text), say, now, ...(pullRequests ? { pullRequests } : {}) });
  const groups = groupsOf({ state, host, moved: groupNews({ files, index, news: quietNews, mates: { has: (groupId) => mates.agentOf(groupId) !== undefined, tell: (groupId, text, once) => mates.news(groupId, text, { wakes: false, once }) } }), changed: groupsChanged, say });
  const groupOfTask = (row: TaskRow): string | null => (row.status === "ok" && row.state !== "open" && row.groupId !== undefined ? row.groupId : groups.of(row.projectId));
  const lists = directionLists({ workspace, now });
  const ownTask: CardTasks["ownTask"] = (caller, tabs) => taskOfCaller(files, index, caller, tabs);
  const directions = directionDelivery({
    state,
    files,
    lists,
    projects: async () => {
      const { groups: all, ungrouped } = await groups.list();
      return [...all.flatMap(({ projects }) => projects), ...ungrouped];
    },
    groupOf: ({ groupId, projectId }) => (groupId !== undefined ? groupId : groups.of(projectId)),
    atWork: () =>
      index.list({ state: "active" }).tasks.flatMap(({ path }) => {
        const folder = folderOfPath(path);
        const read = files.read(folder);
        return read.status === "ok" ? [{ folder, task: read.task }] : [];
      }),
    ownTask,
    isHeld: (folder) => holds.of(folder) !== undefined,
    say,
  });
  const cardGroup: CardTasks["groupOf"] = (card) => {
    const [task] = card.status === "ok" && card.taskId !== null ? index.named(card.taskId) : [];
    if (task) return groupOfTask(task);
    return card.owner?.kind === "group" ? card.owner.id : groups.of(card.owner?.id ?? null);
  };
  const topGroups = async () => (await groups.list()).groups;
  const group = async (groupId: string) => (await topGroups()).find(({ id }) => id === groupId);
  const documents = groupDocuments(workspace);
  const tabs = async (): Promise<readonly AgentTabInfo[]> => (await agentTabs()?.list()) ?? [];
  const nameOf = async (groupId: string): Promise<string | undefined> => (await group(groupId))?.name;
  const crewShown = (): void => {
    matesChanged();
    reports.look();
  };
  const ended = shelf({ state, workspace, host, nameOf, summarize, changed: crewShown, left: (groupId, sessionId) => sessions.left(groupLeaderOf(groupId), sessionId), say, now });
  const mates: Mates = groupMates({
    state,
    shelf: ended,
    workspace,
    host,
    nameOf,
    factsOf: mateFacts({
      workspace,
      files,
      index,
      store,
      groups: topGroups,
      accessOf: (project) => accessOf({ workspace, git }, project),
      tabs,
      groupOfTask,
      groupOfCard: cardGroup,
      crewmateNow: (folder, { crewmate }, there) => holds.of(folder)?.state ?? (crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, there)?.state) ?? "closed",
      directions: directions.forGroupLeader,
      documents,
      now,
    }),
    left: (groupId, sessionId) => sessions.left(groupLeaderOf(groupId), sessionId),
    changed: crewShown,
    ...(gatherMs !== undefined ? { gatherMs } : {}),
    ...(workLastsMs !== undefined ? { workLastsMs } : {}),
    answerChanged: (path) => changed(changeOf([path])),
    say,
    now,
  });
  const reports = agentsReports({ host, facts: sessionFacts({ index, sessions, mates }), say, ...(reportsPace ? { pace: reportsPace } : {}) });
  const startedAnew = (taskId: string): void => {
    sessions.startedAnew(crewmateOf(taskId));
    reports.look();
  };
  const names = tabNames({
    host,
    titleOf(tab) {
      const own = ownTask(tab, [tab]);
      if (own) return "task" in own ? crewmateTitle(own.task) : undefined;
      const groupId = mates.groupOf(tab, [tab]);
      return groupId === undefined ? undefined : group(groupId).then((of) => of && mateTitle(of.name));
    },
    say,
  });
  const ownersWords = ownersWordsIn({ store, groupOf: cardGroup, messages: mates.messages });
  const callers = whoCalls({ ownTask, mateOf: mates.groupOf, index, groupOfTask, group, ownersWords });
  const ownerActed: CrewParts["ownerActed"] = (groupId) => {
    for (const each of groupId === undefined ? mates.groups() : groupId === null ? [] : [groupId]) mates.ownerActed(each);
  };
  const directionMethods = directionService({
    lists,
    group,
    groupLeader: groupLeaderDirections({
      lists,
      group,
      whoMay: directionCallers({ who: callers.of, groupOf: groups.of }),
      sources: directionSources(ownersWords),
      index,
      groupOfTask,
      changed: directionsChanged,
    }),
    tabs,
    changed: directionsChanged,
  });
  const ownCards = mateCards({ mates, documents, store, documentChanged: groupsChanged, merges: mergesToShow });
  const projects = newProjects({ state, workspace, store, git, who: callers.of, tabs, groups, host, accessOf: (project) => accessOf({ workspace, git }, project), writerOfMate: ownCards.writerOf, mates, changed, say, now });
  const queued = queuedStarts({ files, index, starts, isSettling, connected: () => host() !== undefined, news: wakingNews, say, now });
  const edits = taskEdits({ files, index, starts, now });
  const underDirections: DirectionMerges = directionMerges({
    files,
    edits,
    workspace,
    git,
    lists,
    projectsOf: async (groupId) => (await group(groupId))?.projects,
    cardsOf: (task) =>
      cards.places(task).flatMap((place) => {
        const read = store.files.read(place);
        const wrote = store.files.thread(place).flatMap((entry) => (entry.kind === "message" && entry.message.who === "captain" ? [entry.message.at] : []));
        return read.status === "ok" ? [{ saved: read.saved, captainWroteAt: Math.max(0, ...wrote) }] : [];
      }),
    mergeCards: merge,
    landings,
    isHeld: (folder) => holds.of(folder) !== undefined,
    hasTextWaiting: (folder) => isSteered(folder) || messages.of(folder)?.status === "waiting",
  });
  const follows = afterClose({ files, index, store, forget, messages, changed, now });
  const settling: SettleTask = settleTask({
    files,
    index,
    edits,
    workspace,
    git,
    mergeCards: merge,
    isLanding: landings.isLanding,
    openCards: (task) =>
      cards.open(task).flatMap(({ id, decides }) => {
        const read = store.files.read({ owner: ownerOfProject(task.projectId), cardId: id });
        return read.status === "ok" ? [{ title: read.saved.card.title, decides, merges: mergeAfter(read.saved.card.actions) !== undefined }] : [];
      }),
    end,
    messages,
    news: quietNews,
    afterClose: (...closing) => {
      follows(...closing);
      taskClosed();
    },
    now,
    ...(pullRequests ? { pullRequests } : {}),
  });
  return {
    crewmates,
    steers,
    messages,
    news,
    mates,
    shelf: ended,
    names,
    callers,
    ownerActed,
    groups,
    reports,
    groupOfTask,
    turns,
    states,
    timesOf: (task) => (task.startedAt === undefined ? null : taskTimes({ startedAt: task.startedAt, ...(task.closedAt !== undefined ? { closedAt: task.closedAt } : {}) }, states.of(taskFolderOf(task)), cards.places(task).map(store.reviews.of), now())),
    mergeCards: merge,
    landings,
    steering,
    holds,
    starts,
    groupLeaderCalls: groupLeaderCalls({ files, index, edits, settling, underDirections, starts, queued, startedAnew, admit: callers.admit, workspace, git, host, say, now }),
    queued,
    directions,
    directionMethods,
    settingMethods: mateSettings({
      workspace,
      git,
      who: callers.of,
      group,
      ownersWords,
      host,
      tabs,
      accessChanged() {
        groupsChanged();
        void starts.startQueued();
      },
      say,
    }),
    newProjects: projects,
    crewmateCalls: crewmateCalls({
      files,
      index,
      cards,
      turns,
      starts,
      rigorOf({ repoDir, inFolder }) {
        const read = repoDir === undefined || inFolder ? undefined : readSettings(join(workspace, repoDir));
        return read?.ok ? read.settings.rigor : "standard";
      },
      async headOf(task) {
        const at = branchOf(workspace, task);
        return at && (await git.version(at.repo, at.branch));
      },
      now,
    }),
    cardTasks: {
      ownTask,
      mates: ownCards,
      crewsOwn: [projects, costs],
      ownerActed(place) {
        const row = store.index.list({ owner: place.owner }).cards.find(({ path }) => path === cardPaths(place).card);
        ownerActed(row ? cardGroup(row) : null);
      },
      named(ref, projectId) {
        const near = index.named(ref, projectId);
        const [row] = near.length > 0 ? near : index.named(ref);
        const read = row && files.read(folderOfPath(row.path));
        return read?.status === "ok" ? read.task : undefined;
      },
      mergeCards: merge,
      groupOf: cardGroup,
      landings,
      bringBack: (task) => (landings.isLanding(taskFolderOf(task)) ? Promise.resolve({ ok: false, gone: false, reason: "Crew is carrying out your choice on a card of this task." }) : back(task)),
      ownersWords(id) {
        const task = taskOfId(files, index, id);
        return task && steering.ownersWords(taskFolderOf(task));
      },
    },
    taskClosed(id) {
      const task = taskOfId(files, index, id);
      // A file that cannot be read says nothing; one that is gone will never close.
      return task ? !isOpen(task) : index.named(id).length === 0;
    },
    stop() {
      holds.stop();
      landings.stop();
      turns.stop();
      states.stop();
      steers.stop();
      messages.stop();
      news.stop();
      mates.stop();
      ended.stop();
      reports.stop();
      projects.stop();
      starts.stop();
    },
  };
}
