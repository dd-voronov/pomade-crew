// Crew's backend (the manifest's `backend`): Pomade starts it and stops it with itself. It is the one
// process that writes the cards folder; it keeps the card index, serves the card API to Crew's command and
// UI through Pomade, raises the open cards' notices, takes answers to the agents and raises put-off cards again.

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
import { putOffs } from "./putOffs.ts";
import { watchCards } from "./watchCards.ts";

const say = (words: string): void => void process.stdout.write(`${new Date().toISOString()} ${words}\n`);

function start(workspace: string, state: string): void {
  const files = cardFiles(cardsFolderOf(workspace));
  mkdirSync(files.folder, { recursive: true });
  mkdirSync(state, { recursive: true });
  const index = openCardIndex(join(state, "card-index.sqlite"), files);
  say(`cards: ${index.list({ limit: 1 }).count} in ${files.folder}`);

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
    workspace: realpathSync(workspace),
    agentTabs: () => host?.agentTabs,
    delivery,
    changed,
    say,
  });
  const watching = watchCards(files, index, (paths) => changed(changeOf(paths)));
  comingBack.follow();
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(connected) {
        host = connected;
        await connected.api.serve(service);
        await connected.events.subscribe("agentTab.changed", ({ tab }) => delivery.tabChanged(tab));
        await connected.events.subscribe("pomade.ready", ({ startId }) => {
          notices.ready(startId);
          delivery.tryAll();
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
    delivery.stop();
    comingBack.stop();
    pomade.stop();
    index.close();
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
