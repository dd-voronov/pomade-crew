// Crew's backend (the manifest's `backend`): Pomade starts it and stops it with itself. It is the one
// process that writes the cards folder and the tasks folder; it keeps their indexes, serves Crew's API to its
// commands and UI through Pomade, raises the open cards' notices, takes answers to the agents, raises put-off
// cards again, starts crewmates, takes messages to them and their reports to the agents that started them, and
// lands their work when the Owner presses Merge. With the setting `sessions` at `own` it runs the engine instead
// (engine/own.ts), and none of this.

import { mkdirSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { appStateDir, resolveWorkspace, stayConnected } from "pomade-kit/node";
import type { HostClient } from "pomade-kit/sdk";

import { APP_ID, APP_VERSION } from "../app.ts";
import { CLOCK_CHANGED } from "../clock.ts";
import { CARDS_CHANGED, type CardsChanged } from "../cards/api.ts";
import { TASKS_CHANGED, type TasksChanged } from "../tasks/api.ts";
import { taskFolderOf } from "../tasks/record.ts";
import { answerDelivery } from "./answerDelivery.ts";
import { cardAgents } from "./cardAgents.ts";
import { macClock } from "./macClock.ts";
import { cardFiles, cardsFolderOf } from "./cardFiles.ts";
import { cardReviews } from "./cardReviews.ts";
import { openCardIndex } from "./cardIndex.ts";
import { cardNotices } from "./cardNotices.ts";
import { accessFolderOf } from "./projectAccess.ts";
import { groupDocuments, groupsFolderOf } from "./groupDocuments.ts";
import { groupRowCounts } from "./groupRowCounts.ts";
import { groupService } from "./groupService.ts";
import { DIRECTIONS_CHANGED } from "../directions/api.ts";
import { GROUPS_CHANGED } from "../groups/api.ts";
import { groupList } from "../groups/tree.ts";
import { MATES_CHANGED } from "../mates/api.ts";
import { summaryModels, summaryRuns } from "./mates/summaryRun.ts";
import { MESSAGES_FILE } from "./mates/mateState.ts";
import { mateService } from "./mates/mateService.ts";
import { CONVERSATIONS_FOLDER } from "./mates/conversations.ts";
import { SETTINGS_FILE } from "./mates/foldSettings.ts";
import { DIRECTIONS_FILE } from "./directionLists.ts";
import { watchFolder } from "./watchFolder.ts";
import { cardService, changeOf, writerOfCard } from "./cardService.ts";
import { crewParts } from "./crewParts.ts";
import { startOwn } from "./engine/own.ts";
import { endLeftPrograms } from "./engine/engines.ts";
import { ownHas, tellingOffWay } from "./engine/offWay.ts";
import { runsOf, sessionsAtStart } from "./engine/sessions.ts";
import { fileLinks } from "./fileLinks.ts";
import { endOwnMates } from "./engine/ownMates.ts";
import { memoryLog } from "./memoryLog.ts";
import { crewUpdates } from "./firstMate/updates.ts";
import { gitOf } from "./git.ts";
import { gitHubOf } from "./github/gitHub.ts";
import { privateFiles } from "./privateFiles.ts";
import { AGENTS_READY } from "./provider/ready.ts";
import { pullRequests } from "./pullRequests.ts";
import { putOffs } from "./putOffs.ts";
import { crewSwitch } from "./switch/crewSwitch.ts";
import { gate } from "./switch/gate.ts";
import { terminalsNow } from "./switch/terminalsNow.ts";
import { taskChanges } from "./taskChanges.ts";
import { taskFiles, tasksFolderOf } from "./taskFiles.ts";
import { folderOfPath, openTaskIndex } from "./taskIndex.ts";
import { taskService } from "./taskService.ts";
import { taskOfId } from "./taskWaits.ts";
import { watchCards } from "./watchCards.ts";
import { watchTasks } from "./watchTasks.ts";

/** What Crew was opening or typing in Pomade when the switch was pressed ends within this. */
const STILL_WITHIN_MS = 10_000;
/** The answer to the switch goes out before Crew ends. */
const ANSWERED_WITHIN_MS = 100;

const say = (words: string): void => void process.stdout.write(`${new Date().toISOString()} ${words}\n`);

function start(root: string, state: string): void {
  const workspace = realpathSync(root);
  const files = cardFiles(cardsFolderOf(workspace));
  mkdirSync(files.folder, { recursive: true });
  mkdirSync(state, { recursive: true });
  crewUpdates({ state, workspace, version: APP_VERSION, quiet: true, say });
  const runs = runsOf(state, "terminals", say);
  /** Holds what Crew starts in Pomade while the crew is being switched. */
  const stillness = gate();
  void endLeftPrograms(workspace, say);
  const index = openCardIndex(join(state, "card-index.sqlite"), files);
  say(`cards: ${index.list({ limit: 1 }).count} in ${files.folder}`);

  let host: HostClient | undefined;
  // With Pomade away there is nobody to tell: a UI reads anew when it connects.
  const publish = (event: string, change: CardsChanged | TasksChanged): void =>
    void host?.events.publish(event, change).catch((error: unknown) => say(`${event} was not published: ${String(error)}`));
  const tasksChanged = taskChanges((change) => {
    publish(TASKS_CHANGED, change);
    crew.reports.look();
    void rowCounts.follow();
  });
  const tasks = tasksChanged.noting(taskFiles(tasksFolderOf(workspace)));
  mkdirSync(tasks.folder, { recursive: true });
  const taskIndex = openTaskIndex(join(state, "task-index.sqlite"), tasks);
  say(`tasks: ${taskIndex.list({ limit: 1 }).count} in ${tasks.folder}`);

  const reviews = cardReviews({ files, state });
  const store = { files, index, agents: cardAgents(state), reviews };
  const notices = cardNotices({
    state,
    index,
    files,
    host: () => host,
    source: APP_ID,
    // Pomade gives an app's state as `<its data>/app-state/<app id>`.
    userData: dirname(dirname(state)),
    say,
  });
  const changed = (change: CardsChanged): void => {
    publish(CARDS_CHANGED, change);
    notices.follow();
    comingBack.follow();
    crew.states.cardsChanged();
    void rowCounts.follow();
  };
  const delivery = answerDelivery({
    state,
    agentOf: (place) => writerOfCard(store, (id) => taskOfId(tasks, taskIndex, id), place),
    agentTabs: () => host?.agentTabs,
    carry(place, text) {
      const read = files.read(place);
      const task = read.status === "ok" && read.saved.card.taskId !== undefined ? taskOfId(tasks, taskIndex, read.saved.card.taskId) : undefined;
      return task ? crew.directions.carry(taskFolderOf(task), text) : Promise.resolve({ text, sent: () => {} });
    },
    changed: ({ owner, cardId }) => publish(CARDS_CHANGED, { cards: [{ cardId, owner }] }),
    say,
  });
  const git = gitOf();
  const tell = (event: string) => (): void => {
    host?.events.publish(event, {}).catch((error: unknown) => say(`${event} was not published: ${String(error)}`));
  };
  const clock = macClock({ changed: tell(CLOCK_CHANGED), say });
  void clock.look();
  const tellGroupsChanged = tell(GROUPS_CHANGED);
  const groupsChanged = (): void => {
    tellGroupsChanged();
    void rowCounts.setAll();
  };
  const directionsChanged = tell(DIRECTIONS_CHANGED);
  const crew = crewParts({
    files: tasks,
    index: taskIndex,
    store,
    state,
    workspace,
    git,
    ...privateFiles({ files: tasks, index: taskIndex, workspace, git }),
    pullRequests: pullRequests({ gitHub: gitHubOf(), git, workspace, say }),
    summarize: summaryRuns({ folder: join(state, "summary-run"), models: summaryModels(() => host?.state) }),
    host: () => host,
    changed,
    closed: () => comingBack.follow(),
    groupsChanged,
    directionsChanged,
    matesChanged: tell(MATES_CHANGED),
    taskChanged: tasksChanged.note,
    say,
  });
  const rowCounts = groupRowCounts({ host: () => host, openCards: () => index.list({ state: "open" }).cards, groupOf: crew.cardTasks.groupOf, say });
  const comingBack = putOffs({ store, taskClosed: crew.taskClosed, changed, say });
  const service = cardService({
    store,
    workspace,
    agentTabs: () => host?.agentTabs,
    delivery,
    tasks: crew.cardTasks,
    links: fileLinks({ workspace, git, host: () => host, say }),
    changed,
    say,
  });
  const { crewmates, steers, messages, news, mates, turns, states, steering, starts, landings, groups } = crew;
  const crewmateService = taskService({ files: tasks, index: taskIndex, workspace, starts, groupOfTask: crew.groupOfTask, crewmateCalls: crew.crewmateCalls, answered: crew.directions.answered, groupLeaderCalls: crew.groupLeaderCalls, callers: crew.callers, ownerActed: crew.ownerActed, matesSentOn: mates.sendOn, messages, steering, timesOf: crew.timesOf, agentTabs: () => host?.agentTabs });
  const watchingTasks = watchTasks(tasks, taskIndex, (paths) => paths.map(folderOfPath).forEach(tasksChanged.note));
  /** An access that was given may be what a task in the queue waits for. */
  const accessChanged = (): void => {
    groupsChanged();
    void starts.startQueued();
  };
  const groupMethods = groupService({ workspace, git, groups, documents: groupDocuments(workspace), changed: accessChanged });
  /** What the Group Leader's side keeps beside the group's document. */
  const isMatesOwn = (path: string): boolean => [DIRECTIONS_FILE, MESSAGES_FILE].includes(basename(path)) || path.split("/").some((part) => part === CONVERSATIONS_FOLDER || part === dirname(SETTINGS_FILE));
  // Both are synced, and a person edits a group's document in any editor.
  const watchingGroups = [groupsFolderOf(workspace), accessFolderOf(workspace)].map((folder) => watchFolder(folder, { heard: (path) => path === null || !isMatesOwn(path), read: accessChanged }));
  // The lists of the groups and the one for all of them, which stands in the app's own folder.
  watchingGroups.push(watchFolder(dirname(groupsFolderOf(workspace)), { heard: (path) => path !== null && basename(path) === DIRECTIONS_FILE, read: directionsChanged }));
  /** Finds the crewmates and their starters again among Pomade's tabs, then sends what waits for them. */
  const followCrewmates = async (): Promise<void> => {
    await starts.recover();
    if (host) crewmates.followAll(await host.agentTabs.list());
    await states.look();
    steers.tryAll();
    messages.tryAll();
    news.tryAll();
    if (host) mates.follow(await host.agentTabs.list());
    if (host) (await host.agentTabs.list()).forEach(crew.names.seen);
    landings.tryAll();
    crew.newProjects.tryAll();
    crew.queued.sweep();
    await turns.look();
    await starts.startQueued();
  };
  const watching = watchCards(files, index, (paths) => changed(changeOf(paths)));
  comingBack.follow();
  const switching = crewSwitch({
    workspace,
    sessions: "terminals",
    host: () => host,
    async still() {
      if (await stillness.shut(STILL_WITHIN_MS)) return { letGo: stillness.open };
      stillness.open();
      return "Pomade is still opening an agent for Crew. Try again in a moment.";
    },
    async now() {
      const tabs = (await host?.agentTabs.list()) ?? [];
      return (groups) => terminalsNow({ files: tasks, crew, gate: stillness }, tabs, groups);
    },
    end: () => void setTimeout(stop, ANSWERED_WITHIN_MS),
    say,
  });
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(connected) {
        // Before anything is read of the tabs: those of a new run say nothing of the turns the last one cut short.
        const { startId } = await connected.info();
        const run = runs.nameOf(startId);
        if (runs.left !== undefined) endOwnMates({ state, groups: groupList(await connected.project.list()).groups.map(({ id }) => id), shelf: crew.shelf, say });
        runs.note();
        steering.pomadeRuns(run);
        mates.pomadeRuns(run);
        host = stillness.through(connected);
        await connected.api.serve({ ...clock.handlers, ...switching.handlers, ...switching.untilThen({ ...tellingOffWay({ ...service, ...crewmateService }, ownHas(workspace)), ...groupMethods, ...crew.directionMethods, ...crew.settingMethods, ...crew.newProjects.methods, ...mateService(mates, () => connected.agentTabs.list()) }) });
        await connected.events.subscribe("agentTab.changed", (change) => {
          crewmates.tabChanged(change);
          // Once the crewmate is known by the session the tab has now.
          delivery.tabChanged(change.tab);
          if (change.changes.includes("opened")) steering.tabOpened(change.tab);
          states.tabChanged(change);
          turns.tabChanged(change);
          crew.directions.tabChanged(change.tab);
          steers.tabChanged(change.tab);
          messages.tabChanged(change.tab);
          news.tabChanged(change.tab);
          mates.tabChanged(change);
          // Once the crew is known by the session the tab has now.
          crew.names.seen(change.tab);
          landings.tryAll();
          void starts.startQueued();
        });
        await connected.events.subscribe("agentTab.promptDropped", ({ tabId }) => mates.promptDropped(tabId));
        await connected.events.subscribe("agentTab.exited", (exit) => {
          steering.tabExited(exit);
          mates.tabExited(exit);
        });
        for (const event of ["project.updated", "project.created", "project.removed", "project.renamed"] as const) await connected.events.subscribe(event, () => void groups.follow());
        await connected.events.subscribe("pomade.ready", ({ startId }) => {
          notices.ready(startId);
          delivery.tryAll();
          void groups.follow();
          void rowCounts.setAll();
          followCrewmates().catch((error: unknown) => say(`the crewmates were not found again: ${String(error)}`));
        });
        await connected.events.subscribe(AGENTS_READY, () => crew.reports.all());
        delivery.tryAll();
        void groups.follow();
        void rowCounts.setAll();
        crew.reports.all();
        say("connected to Pomade");
      },
      onDisconnect() {
        host = undefined;
        notices.away();
      },
      onRejected: (reason) => say(`Pomade refused the connection: ${reason}`),
    },
  );
  const stop = (): void => {
    watching.stop();
    watchingTasks.stop();
    for (const each of watchingGroups) each.stop();
    tasksChanged.stop();
    crew.stop();
    reviews.stop();
    delivery.stop();
    comingBack.stop();
    pomade.stop();
    index.close();
    taskIndex.close();
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

const workspace = resolveWorkspace();
const state = appStateDir();
if (workspace === null || state === null) {
  say(`not started: ${workspace === null ? "no workspace is open" : "POMADE_APP_STATE is not set"}; Pomade starts this backend`);
  process.exitCode = 1;
} else {
  if (sessionsAtStart(workspace, say) === "own") startOwn(workspace, state, say);
  else start(workspace, state);
  memoryLog(say);
}
