// The backend while the crew works in its own sessions: an engine for each top-level group, and the method that tells
// their state. The engine's code is a file of the build beside this one, loaded only here.

import { realpathSync } from "node:fs";

import type { JsonValue } from "pomade-kit/protocol";
import { stayConnected } from "pomade-kit/node";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { APP_VERSION } from "../../app.ts";
import { type LanesParams, ENGINE_METHODS, type EngineStates } from "../../engine/api.ts";
import type { LaneHeld, StartEngine } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";
import { groupList } from "../../groups/tree.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { gitOf } from "../git.ts";
import { groupDocuments } from "../groupDocuments.ts";
import { atWork } from "./atWork.ts";
import { enginesOf } from "./engines.ts";
import { engineFolders } from "./folders.ts";
import { groupTexts } from "./groupTexts.ts";

/** `dist/engine/entry.mjs`, from `dist/backend/main.mjs`. A variable, so that no bundler takes the engine in. */
const ENTRY = new URL("../engine/entry.mjs", import.meta.url).href;

/** Less than the manifest's `stopGraceMs`, after which Pomade ends the backend. */
const STOP_WITHIN_MS = 9500;

function lanesParams(params: JsonValue): LanesParams {
  const { groupId, lane } = (params ?? {}) as { groupId?: unknown; lane?: unknown };
  const text = (value: unknown): value is string | undefined => value === undefined || (typeof value === "string" && value !== "");
  if (!text(groupId) || !text(lane) || (lane !== undefined && groupId === undefined)) throw new HostError("invalid-params", "Give no group, a `groupId`, or a `groupId` with a `lane`.");
  return { ...(groupId === undefined ? {} : { groupId }), ...(lane === undefined ? {} : { lane }) };
}

export function startOwn(root: string, say: (words: string) => void): void {
  const load = async (): Promise<StartEngine> => ((await import(/* @vite-ignore */ ENTRY)) as { startEngine: StartEngine }).startEngine;
  const workspace = realpathSync(root);
  const documents = groupDocuments(workspace);
  let pomadeRun = "";
  let connected: HostClient | undefined;
  const working = atWork({ workspace, say });
  const engines = enginesOf({ workspace, version: APP_VERSION, load, pomadeRun: () => pomadeRun, textsOf: (groupId) => groupTexts({ workspace, documents, groupId, say }), folders: engineFolders({ workspace, git: gitOf(), host: () => connected }), atWork: working.heard, say });
  /** A group's first mate finds a document to fill in with the Owner, as in terminals. */
  const withDocuments = (groups: readonly Group[]): readonly Group[] => {
    for (const group of groups)
      try {
        documents.make(group);
      } catch (error) {
        say(`${group.name}: its GROUP.md was not made: ${String(error)}`);
      }
    return groups;
  };
  const follow = (host: Pick<HostClient, "project">): void => {
    host.project
      .list()
      .then((listed) => engines.follow(withDocuments(groupList(listed).groups)))
      .catch((error: unknown) => say(`the groups were not read: ${String(error)}`));
  };
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(host) {
        pomadeRun = (await host.info()).startId;
        connected = host;
        working.connected(host);
        const state = (): EngineStates => ({ engines: engines.states() });
        const goOn = (params: JsonValue): Promise<JsonValue> => {
          const { groupId, lane } = lanesParams(params);
          if (!engines.goOn(groupId, lane)) throw new HostError("not-found", `No engine runs for the group ${groupId}.`);
          return Promise.resolve(null);
        };
        const halt = (as: LaneHeld) => (params: JsonValue): Promise<JsonValue> => {
          const { groupId, lane } = lanesParams(params);
          if (!engines.halt(as, groupId, lane)) throw new HostError("not-found", lane === undefined ? `No engine runs for the group ${groupId}.` : `The group ${groupId} has no open work ${lane}.`);
          return Promise.resolve(null);
        };
        await host.api.serve(closedToOthers({ [ENGINE_METHODS.state]: () => Promise.resolve(state() as unknown as JsonValue), [ENGINE_METHODS.continue]: goOn, [ENGINE_METHODS.pause]: halt("paused"), [ENGINE_METHODS.stop]: halt("stopped") }, []));
        for (const event of ["project.updated", "project.created", "project.removed", "project.renamed", "pomade.ready"] as const) await host.events.subscribe(event, () => follow(host));
        follow(host);
        say("connected to Pomade; the crew works in its own sessions");
      },
      onDisconnect() {
        connected = undefined;
        working.connected(undefined);
      },
      onRejected: (reason) => say(`Pomade refused the connection: ${reason}`),
    },
  );
  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    working.connected(undefined);
    pomade.stop();
    setTimeout(() => process.exit(0), STOP_WITHIN_MS).unref();
    void engines.stop().finally(() => process.exit(0));
  };
  // Not `once`: a package in the engine (signal-exit) ends the process by the signal when it finds no listener but its own.
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
