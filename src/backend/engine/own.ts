// The backend while the crew works in its own sessions: an engine for each top-level group, and the method that tells
// their state. The engine's code is a file of the build beside this one, loaded only here.

import { realpathSync } from "node:fs";

import type { JsonValue } from "pomade-kit/protocol";
import { stayConnected } from "pomade-kit/node";
import type { HostClient } from "pomade-kit/sdk";

import { APP_VERSION } from "../../app.ts";
import { ENGINE_METHODS, type EngineStates } from "../../engine/api.ts";
import type { StartEngine } from "../../engine/contract.ts";
import { groupList } from "../../groups/tree.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { gitOf } from "../git.ts";
import { enginesOf } from "./engines.ts";
import { engineFolders } from "./folders.ts";

/** `dist/engine/entry.mjs`, from `dist/backend/main.mjs`. A variable, so that no bundler takes the engine in. */
const ENTRY = new URL("../engine/entry.mjs", import.meta.url).href;

/** Pomade ends a backend three seconds after it asked it to stop. */
const STOP_WITHIN_MS = 2500;

export function startOwn(root: string, say: (words: string) => void): void {
  const load = async (): Promise<StartEngine> => ((await import(/* @vite-ignore */ ENTRY)) as { startEngine: StartEngine }).startEngine;
  const workspace = realpathSync(root);
  let connected: HostClient | undefined;
  const engines = enginesOf({ workspace, version: APP_VERSION, load, folders: engineFolders({ workspace, git: gitOf(), host: () => connected }), say });
  const follow = (host: Pick<HostClient, "project">): void => {
    host.project
      .list()
      .then((listed) => engines.follow(groupList(listed).groups))
      .catch((error: unknown) => say(`the groups were not read: ${String(error)}`));
  };
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(host) {
        connected = host;
        const state = (): EngineStates => ({ engines: engines.states() });
        await host.api.serve(closedToOthers({ [ENGINE_METHODS.state]: () => Promise.resolve(state() as unknown as JsonValue) }, []));
        for (const event of ["project.updated", "project.created", "project.removed", "project.renamed", "pomade.ready"] as const) await host.events.subscribe(event, () => follow(host));
        follow(host);
        say("connected to Pomade; the crew works in its own sessions");
      },
      onDisconnect: () => void (connected = undefined),
      onRejected: (reason) => say(`Pomade refused the connection: ${reason}`),
    },
  );
  const stop = (): void => {
    pomade.stop();
    setTimeout(() => process.exit(0), STOP_WITHIN_MS).unref();
    void engines.stop().finally(() => process.exit(0));
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
