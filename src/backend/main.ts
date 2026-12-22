// Crew's backend (the manifest's `backend`): Pomade starts it and stops it with itself. It is the one
// process that writes the cards folder and the tasks folder; it keeps their indexes, serves Crew's API to its
// commands and UI through Pomade, raises the open cards' notices, takes answers to the agents, raises put-off
// cards again, starts crewmates, takes messages to them and their reports to the agents that started them.

import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

import { appStateDir, resolveWorkspace, stayConnected } from "pomade-kit/node";
import type { HostClient } from "pomade-kit/sdk";

import { APP_ID } from "../app.ts";
import { CARDS_CHANGED, type CardsChanged } from "../cards/api.ts";
import { answerDelivery } from "./answerDelivery.ts";
import { cardAgents } from "./cardAgents.ts";
import { cardFiles, cardsFolderOf } from "./cardFiles.ts";
import { openCardIndex } from "./cardIndex.ts";
import { cardNotices } from "./cardNotices.ts";
import { cardService, changeOf, writerOfCard } from "./cardService.ts";
import { crewmateCalls } from "./crewmateCalls.ts";
import { crewmateCards } from "./crewmateCards.ts";
import { crewmateTabs } from "./crewmateTabs.ts";
import { crewmateTurns } from "./crewmateTurns.ts";
import { gitOf } from "./git.ts";
import { keptTexts } from "./keptTexts.ts";
import { putOffs } from "./putOffs.ts";
import { crewmateStarts } from "./startCrewmate.ts";
import { taskFiles, tasksFolderOf } from "./taskFiles.ts";
import { openTaskIndex } from "./taskIndex.ts";
import { taskService } from "./taskService.ts";
import { watchCards } from "./watchCards.ts";
import { watchTasks } from "./watchTasks.ts";

const say = (words: string): void => void process.stdout.write(`${new Date().toISOString()} ${words}\n`);

function start(root: string, state: string): void {
  const workspace = realpathSync(root);
  const files = cardFiles(cardsFolderOf(workspace));
  mkdirSync(files.folder, { recursive: true });
  mkdirSync(state, { recursive: true });
  const index = openCardIndex(join(state, "card-index.sqlite"), files);
  say(`cards: ${index.list({ limit: 1 }).count} in ${files.folder}`);

  const tasks = taskFiles(tasksFolderOf(workspace));
  mkdirSync(tasks.folder, { recursive: true });
  const taskIndex = openTaskIndex(join(state, "task-index.sqlite"), tasks);
  say(`tasks: ${taskIndex.list({ limit: 1 }).count} in ${tasks.folder}`);

  let host: HostClient | undefined;
  const store = { files, index, agents: cardAgents(state) };
  const publish = (change: CardsChanged): void => {
    // With Pomade away there is nobody to tell: a UI reads its cards again when it connects.
    host?.events.publish(CARDS_CHANGED, change).catch((error: unknown) => say(`${CARDS_CHANGED} was not published: ${String(error)}`));
  };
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
    publish(change);
    notices.follow();
    comingBack.follow();
  };
  const comingBack = putOffs({ store, changed, say });
  const delivery = answerDelivery({
    state,
    agentOf: (place) => writerOfCard(store, place),
    agentTabs: () => host?.agentTabs,
    changed: ({ owner, cardId }) => publish({ cards: [{ cardId, owner }] }),
    say,
  });
  const service = cardService({
    store,
    workspace,
    agentTabs: () => host?.agentTabs,
    delivery,
    changed,
    say,
  });
  const crewmates = crewmateTabs({ files: tasks, index: taskIndex });
  const messages = keptTexts({
    folder: join(state, "messages"),
    what: "The message",
    agentOf: crewmates.agentOf,
    agentTabs: () => host?.agentTabs,
    changed: () => {},
    say,
  });
  const news = keptTexts({
    folder: join(state, "news"),
    what: "The news",
    agentOf: crewmates.starterOf,
    agentTabs: () => host?.agentTabs,
    changed: () => {},
    say,
  });
  const crewCards = crewmateCards(store);
  const turns = crewmateTurns({ files: tasks, index: taskIndex, state, agentTabs: () => host?.agentTabs, openCards: crewCards.open, messages, news, say });
  const starts = crewmateStarts({ files: tasks, index: taskIndex, state, workspace, git: gitOf(), host: () => host, say });
  const calls = crewmateCalls({ files: tasks, index: taskIndex, cards: crewCards, turns, starts });
  const crewmateService = taskService({ files: tasks, index: taskIndex, workspace, starts, crewmateCalls: calls, messages, agentTabs: () => host?.agentTabs });
  const watchingTasks = watchTasks(tasks, taskIndex);
  /** Finds the crewmates and their starters again among Pomade's tabs, then sends what waits for them. */
  const followCrewmates = async (): Promise<void> => {
    await starts.recover();
    if (host) crewmates.followAll(await host.agentTabs.list());
    messages.tryAll();
    news.tryAll();
    await turns.look();
  };
  const watching = watchCards(files, index, (paths) => changed(changeOf(paths)));
  comingBack.follow();
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(connected) {
        host = connected;
        await connected.api.serve({ ...service, ...crewmateService });
        await connected.events.subscribe("agentTab.changed", (change) => {
          delivery.tabChanged(change.tab);
          crewmates.tabChanged(change);
          turns.tabChanged(change);
          messages.tabChanged(change.tab);
          news.tabChanged(change.tab);
        });
        await connected.events.subscribe("pomade.ready", ({ startId }) => {
          notices.ready(startId);
          delivery.tryAll();
          followCrewmates().catch((error: unknown) => say(`the crewmates were not found again: ${String(error)}`));
        });
        delivery.tryAll();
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
    turns.stop();
    messages.stop();
    news.stop();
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
  start(workspace, state);
}
