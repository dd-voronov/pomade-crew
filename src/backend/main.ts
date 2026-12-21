// Crew's backend (the manifest's `backend`): Pomade starts it and stops it with itself. It is the one
// process that writes the cards folder; it keeps the card index and serves the card API to Crew's command
// and UI through Pomade.

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { appStateDir, resolveWorkspace, stayConnected } from "pomade-kit/node";
import type { HostClient } from "pomade-kit/sdk";

import { CARDS_CHANGED, type CardsChanged } from "../cards/api.ts";
import { cardAgents } from "./cardAgents.ts";
import { cardFiles, cardsFolderOf } from "./cardFiles.ts";
import { openCardIndex } from "./cardIndex.ts";
import { cardService, changeOf } from "./cardService.ts";
import { watchCards } from "./watchCards.ts";

const say = (words: string): void => void process.stdout.write(`${new Date().toISOString()} ${words}\n`);

function start(workspace: string, state: string): void {
  const files = cardFiles(cardsFolderOf(workspace));
  mkdirSync(files.folder, { recursive: true });
  mkdirSync(state, { recursive: true });
  const index = openCardIndex(join(state, "card-index.sqlite"), files);
  say(`cards: ${index.list({ limit: 1 }).count} in ${files.folder}`);

  let host: HostClient | undefined;
  const changed = (change: CardsChanged): void => {
    // With Pomade away there is nobody to tell: a UI reads its cards again when it connects.
    host?.events.publish(CARDS_CHANGED, change).catch((error: unknown) => say(`${CARDS_CHANGED} was not published: ${String(error)}`));
  };
  const service = cardService({
    store: { files, index, agents: cardAgents(state) },
    agentTabs: async () => (host ? host.agentTabs.list() : []),
    changed,
  });
  const watching = watchCards(files, index, (paths) => changed(changeOf(paths)));
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(connected) {
        host = connected;
        await connected.api.serve(service);
        say("connected to Pomade");
      },
      onDisconnect() {
        host = undefined;
      },
      onRejected: (reason) => say(`Pomade refused the connection: ${reason}`),
    },
  );
  const stop = (): void => {
    watching.stop();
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
