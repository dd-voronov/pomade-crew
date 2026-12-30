// The backend while the crew works in its own sessions: an engine for each top-level group, and the method that tells
// their state. The engine's code is a file of the build beside this one, loaded only here.

import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { JsonValue } from "pomade-kit/protocol";
import { stayConnected } from "pomade-kit/node";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { APP_VERSION } from "../../app.ts";
import { CLOCK_CHANGED } from "../../clock.ts";
import { ENGINE_METHODS, type EngineStates, type LanesParams } from "../../engine/api.ts";
import type { EngineCode, LaneHeld } from "../../engine/contract.ts";
import { GENERAL_INSTRUCTIONS, KEEP_AWAKE } from "../../engine/fileSwitch.ts";
import { LIMITS_CHANGED } from "../../engine/limits.ts";
import { MERGE_ALONE_CHANGED } from "../../engine/mergeAlone.ts";
import { RUNBOOKS_CHANGED } from "../../engine/runbooks.ts";
import { WORK_CHANGED } from "../../engine/workApi.ts";
import type { Group, GroupList } from "../../groups/api.ts";
import { groupList } from "../../groups/tree.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { answererOf } from "../firstMate/answer.ts";
import { mateDocuments } from "../firstMate/documents.ts";
import { aboutsOf, knowledgeOf, openWorkOf, workspaceFacts } from "../firstMate/knows.ts";
import { onRow, waitingOn } from "../firstMate/lines.ts";
import { lookedIn } from "../firstMate/looked.ts";
import { firstMateMethods } from "../firstMate/methods.ts";
import { workspaceMate } from "../firstMate/mate.ts";
import { overviewOf } from "../firstMate/overview.ts";
import { firstMateRow } from "../firstMate/row.ts";
import { readingOf } from "../firstMate/readingLock.ts";
import { routerOf } from "../firstMate/router.ts";
import { mateModels, modelRuns } from "../firstMate/runs.ts";
import { mateChoices } from "../firstMate/settings.ts";
import { crewUpdates } from "../firstMate/updates.ts";
import { gitOf } from "../git.ts";
import { groupDocuments } from "../groupDocuments.ts";
import { macClock } from "../macClock.ts";
import { AGENT_FOLDER } from "./agentFolder.ts";
import { atWork } from "./atWork.ts";
import { crewBrowsers } from "./browsers.ts";
import { closedTaskNews } from "./closedTaskNews.ts";
import { crewAgent } from "./crewAgent.ts";
import { enginesOf, STARTED_NEWS } from "./engines.ts";
import { engineFiles } from "./files.ts";
import { engineFolders } from "./folders.ts";
import { awakeSetting, generalSetting } from "./fileSwitch.ts";
import { groupTexts } from "./groupTexts.ts";
import { crewInstructions } from "./instructions.ts";
import { keptWorks } from "./keptWork.ts";
import { limitSettings } from "./limits.ts";
import { leftOutWork } from "./leftOutWork.ts";
import { mergeAloneChoice } from "./mergeAlone.ts";
import { projectChoices } from "./projectChoices.ts";
import { ownersFiles } from "./ownersFiles.ts";
import { crewRunbooks } from "./runbooks.ts";
import { crewScreens } from "./screens.ts";
import { sessionReports } from "./sessionReports.ts";
import { sessionFiles } from "./sessionFiles.ts";
import { sessionView } from "./sessionView.ts";
import { runsOf } from "./sessions.ts";
import { leftWords, terminalsCrew } from "./terminalsCrew.ts";
import { ownMates } from "./ownMates.ts";
import { MATES_CHANGED } from "../../mates/api.ts";
import { conversations } from "../mates/conversations.ts";
import { endMate } from "../mates/endMate.ts";
import { mateStates } from "../mates/mateState.ts";
import { shelf } from "../mates/shelf.ts";
import { summaryModels, summaryRuns } from "../mates/summaryRun.ts";
import { crewSwitch } from "../switch/crewSwitch.ts";
import { ownNow } from "../switch/ownNow.ts";

/** `dist/engine/entry.mjs`, from `dist/backend/main.mjs`. A variable, so that no bundler takes the engine in. */
const ENTRY = new URL("../engine/entry.mjs", import.meta.url).href;

/** Beside it, where the build puts them. */
const BUILT_IN_RUNBOOKS = fileURLToPath(new URL("../engine/resources/self-source/resources/runbooks", import.meta.url));

/** Less than the manifest's `stopGraceMs`, after which Pomade ends the backend. */
const STOP_WITHIN_MS = 9500;

function lanesParams(params: JsonValue): LanesParams {
  const { groupId, lane } = (params ?? {}) as { groupId?: unknown; lane?: unknown };
  const text = (value: unknown): value is string | undefined => value === undefined || (typeof value === "string" && value !== "");
  if (!text(groupId) || !text(lane) || (lane !== undefined && groupId === undefined)) throw new HostError("invalid-params", "Give no group, a `groupId`, or a `groupId` with a `lane`.");
  return { ...(groupId === undefined ? {} : { groupId }), ...(lane === undefined ? {} : { lane }) };
}

/** The answer to the switch goes out before Crew ends. */
const ANSWERED_WITHIN_MS = 100;

/** `state` is the app's machine-local folder. */
export function startOwn(root: string, state: string, say: (words: string) => void): void {
  const code = async (): Promise<EngineCode> => (await import(/* @vite-ignore */ ENTRY)) as EngineCode;
  const workspace = realpathSync(root);
  const updates = crewUpdates({ state, workspace, version: APP_VERSION, say });
  const documents = groupDocuments(workspace);
  let pomadeRun = "";
  let connected: HostClient | undefined;
  const turned = (event: string) => (): void => void connected?.events.publish(event, {}).catch((error: unknown) => say(`${event} was not told: ${String(error)}`));
  const clock = macClock({
    changed() {
      // Its cards name times.
      screens.accountChanged();
      turned(CLOCK_CHANGED)();
    },
    say,
  });
  void clock.look();
  const awake = awakeSetting({
    workspace,
    changed() {
      working.awakeTurned();
      turned(KEEP_AWAKE.changed)();
    },
    say,
  });
  const working = atWork({ workspace, keepAwake: awake.isOn, say });
  const browsers = crewBrowsers({ workspace, say });
  const git = gitOf();
  const matesOfTerminals = mateStates(state, say);
  const matesChanged = (): void => void connected?.events.publish(MATES_CHANGED, {}).catch((error: unknown) => say(`the Group Leaders' change was not told: ${String(error)}`));
  const ended = shelf({ state, workspace, host: () => connected, nameOf: async (groupId) => (await listed()).groups.find(({ id }) => id === groupId)?.name, summarize: summaryRuns({ folder: join(state, "summary-run"), models: summaryModels(() => connected?.state) }), changed: matesChanged, say });
  const terminals = terminalsCrew({ workspace, mates: matesOfTerminals, ended: ended.ofTab });
  const mates = ownMates({ state, shelf: ended, say });
  const lookAtMate = (groupId: string): void => {
    const engine = engines.engineOf(groupId)?.engine;
    if (engine) mates.look(groupId, engine.sessions);
  };
  const runs = runsOf(state, "own", say);
  const tree = async (): ReturnType<HostClient["project"]["list"]> => {
    if (!connected) throw new Error("Pomade is away");
    return connected.project.list();
  };
  const listed = async (): Promise<GroupList> => groupList(await tree());
  const general = generalSetting({ workspace, changed: turned(GENERAL_INSTRUCTIONS.changed), say });
  const limits = limitSettings({ workspace, changed: turned(LIMITS_CHANGED), say });
  const agent = crewAgent({ workspace, openLogin: async () => (await code()).openLogin, host: () => connected, loginReplaced: () => engines.loginReplaced(), crewmates: working.crewmates, accountChanged() {
    screens.accountChanged();
    mate.look();
  }, general: general.isOn, say });
  const mergeAlone = mergeAloneChoice({ workspace, state, hasGroup: async (groupId) => (await listed()).groups.some(({ id }) => id === groupId), changed: turned(MERGE_ALONE_CHANGED), say });
  const runbooks = crewRunbooks({ workspace, ownFolder: `${AGENT_FOLDER}/runbooks`, builtIn: BUILT_IN_RUNBOOKS, ask: (request, args) => engines.ask(request, args), changed: () => void connected?.events.publish(RUNBOOKS_CHANGED, {}).catch((error: unknown) => say(`the runbooks' change was not told: ${String(error)}`)), say });
  const files = ownersFiles({ workspace, git, documents, groups: listed, reread: () => engines.rereadDirections(), accessChanged: () => engines.accessChanged(), say });
  const saidOnce = new Set<string>();
  const sayOnce = (words: string): void => {
    if (!saidOnce.has(words)) say(words);
    saidOnce.add(words);
  };
  let followed = false;
  /** As last read from Pomade. */
  let groupsNow: readonly Group[] = [];
  const enginesNow = (): { running: string[]; starting: boolean } => {
    const states = engines.states();
    return { running: states.filter(({ status }) => status === "running").map(({ groupId }) => groupId), starting: !followed || states.some(({ status }) => status === "starting") };
  };
  /** On their way to a session, or with what the Owner sends from a card. */
  const sentFiles = sessionFiles();
  const sessions = sessionView({ workspace, files: sentFiles, engineOf: (groupId) => engines.engineOf(groupId), engines: enginesNow, written: conversations(workspace), ended(groupId, at) {
    const engine = engines.engineOf(groupId)?.engine;
    if (engine) mates.fresh(groupId, engine.sessions, at);
  }, say });
  const engines = enginesOf({ workspace, version: APP_VERSION, load: async () => (await code()).startEngine, pomadeRun: () => pomadeRun, textsOf: (groupId) => agent.withInstructions(groupTexts({ workspace, documents, groupId, name: () => groupsNow.find(({ id }) => id === groupId)?.name, others: () => groupsNow.flatMap(({ id, name, projects }) => (id === groupId ? [] : [{ name, projects: projects.map((project) => project.name) }])), specialists: agent.specialists.listOf(groupId), passed: { isOn: mate.isOn, ids: () => mate.openIn(groupId), beside: () => mate.besideIn(groupId) }, say })), passedOf: (groupId) => mate.passedOf(groupId), cardsOf: files.cardsOf, directionsChanged: files.directionsChanged, folders: engineFolders({ workspace, git, leftIn: terminals.holds, host: () => connected }), projects: { git, host: () => connected, list: listed, follow: () => followNow() }, agent: agent.start, specialists: agent.specialists, limits, runbooks: runbooks.forEngine, account: agent.account, mergeAlone, browsers, atWork: (group, now) => {
    working.heard(group, now);
    reports.look();
  }, started: (groupId, engine) => mates.started(groupId, engine.sessions), news: (groupId, channel, payload) => {
    if (channel === "inf:event" || channel === STARTED_NEWS) lookAtMate(groupId);
    sessions.heard(groupId, channel, payload);
    screens.heard(groupId, channel, payload);
    written.heard(groupId, channel, payload);
    reports.heard(groupId, channel, payload);
    mate.heard(groupId, channel);
    if (channel === STARTED_NEWS) works.started(groupId);
    if (closedTaskNews(engines.running(), groupId, channel, payload)) workChanged();
  }, say });
  const screens = crewScreens({ workspace, state, git, host: () => connected, running: engines.running, terminals, endedAt: mates.endedAt, isPassed: (groupId, askId) => mate.passedOf(groupId).state(askId) !== undefined, files: sentFiles, account: { read: agent.account.state, tryAgain: agent.account.tryAgain }, changed: () => firstMate.changed(), say });
  const abouts = aboutsOf({ workspace, documents, say });
  const looked = lookedIn(state, say);
  const mateTexts = mateDocuments(workspace);
  const settings = mateChoices({ workspace, state: () => connected?.state, turned: () => mate.turned(), say });
  const facts = workspaceFacts({ workspace, documents: mateTexts, instructions: crewInstructions({ workspace, agentFolder: join(workspace, AGENT_FOLDER), say }), readsInstructions: settings.readsInstructions, say });
  const mateRuns = { ask: modelRuns({ folder: join(state, "first-mate-run"), configDir: join(workspace, AGENT_FOLDER), ended: ({ code }, pick) => void (code === 0 && settings.ran(pick)) }), models: mateModels(() => connected?.state) };
  const mate = workspaceMate({
    workspace,
    isOn: settings.isOn,
    router: routerOf(mateRuns),
    answerer: answererOf({ ...mateRuns, documents: mateTexts, readingOf: (groups) => readingOf(workspace, groups) }),
    groups: listed,
    knows: async (groups) => knowledgeOf(groups, abouts, await openWorkOf(engines.running(), screens.cards()), facts(groups.groups)),
    waiting: () => waitingOn(screens.cards()),
    states: engines.states,
    engineOf: engines.engineOf,
    changed: () => firstMate.changed(),
    say,
  });
  const firstMate = firstMateMethods({ host: () => connected, list: tree, read: overviewOf({ list: tree, states: engines.states, running: engines.running, cards: screens.cards, hindrance: () => screens.hindrance() ?? mate.hindrance(), abouts, looked, isOn: mate.isOn, update: updates.card, kept: mate.kept, say }), mate, files: sentFiles, abouts, documents: mateTexts, choices: settings, looked, updates, settled: () => row.follow(), say });
  const row = firstMateRow({
    host: () => connected,
    now: () => onRow(mate.isOn(), screens.cards(), mate.kept.lists(), updates.card()),
    say,
  });
  const written = engineFiles({ workspace, running: engines.running, say });
  const reports = sessionReports({ running: engines.running, say });
  const workChanged = (): void => void connected?.events.publish(WORK_CHANGED, {}).catch((error: unknown) => say(`the change of the kept work was not told: ${String(error)}`));
  const works = keptWorks({ workspace, engineOf: (groupId) => engines.engineOf(groupId), git, changed: workChanged, say });
  const leftOut = leftOutWork({ engineOf: (groupId) => engines.engineOf(groupId), changed: (groupId) => screens.heard(groupId, "inf:cards", null) });
  const choices = projectChoices({ workspace, git, engineOf: (groupId) => engines.engineOf(groupId) });
  /** A group's leader finds a document to fill in with the Owner, as in terminals. */
  const withDocuments = (groups: readonly Group[]): readonly Group[] => {
    for (const group of groups)
      try {
        documents.make(group);
      } catch (error) {
        say(`${group.name}: its GROUP.md was not made: ${String(error)}`);
      }
    return groups;
  };
  const followNow = async (): Promise<void> => {
    groupsNow = (await listed()).groups;
    await engines.follow(withDocuments(groupsNow));
    followed = true;
    screens.started();
    mate.groupsAre(groupsNow);
    row.setAgain();
    firstMate.changed();
  };
  const follow = (): void => void followNow().catch((error: unknown) => say(`the groups were not read: ${String(error)}`));
  const switching = crewSwitch({
    workspace,
    sessions: "own",
    host: () => connected,
    still() {
      engines.freeze(true);
      return Promise.resolve({ letGo: () => engines.freeze(false) });
    },
    now: () => Promise.resolve(() => ownNow(engines.running(), enginesNow().starting)),
    end() {
      row.leave();
      setTimeout(stop, ANSWERED_WITHIN_MS);
    },
    say,
  });
  const pomade = stayConnected(
    { role: "backend" },
    {
      async onConnect(host) {
        pomadeRun = runs.nameOf((await host.info()).startId);
        if (runs.left !== undefined) {
          const tabs = await host.agentTabs.list();
          // The app's state has the Group Leaders of every workspace opened on this Mac; the others' go on as they are.
          const here = new Set(groupList(await host.project.list()).groups.map(({ id }) => id));
          for (const groupId of matesOfTerminals.groups().filter((id) => here.has(id))) endMate({ states: matesOfTerminals, shelf: ended, now: Date.now }, groupId, tabs);
        }
        runs.note();
        connected = host;
        working.connected(host);
        sessions.connected(host);
        files.connected(host);
        const states = (): EngineStates => ({ engines: engines.states() });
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
        await host.api.serve({ ...clock.handlers, ...switching.handlers, ...switching.untilThen({ ...closedToOthers({ [ENGINE_METHODS.state]: () => Promise.resolve(states() as unknown as JsonValue), [ENGINE_METHODS.continue]: goOn, [ENGINE_METHODS.pause]: halt("paused"), [ENGINE_METHODS.stop]: halt("stopped"), ...agent.handlers, ...general.handlers, ...awake.handlers, ...limits.handlers, ...runbooks.handlers, ...sessions.handlers, ...files.handlers, ...works.handlers, ...leftOut.handlers, ...choices.handlers, ...mergeAlone.handlers }, []), ...firstMate.handlers, ...screens.handlers }) });
        await agent.connected(host);
        const sayWhoIsLeft = async (): Promise<void> => leftWords(terminals.left(await host.agentTabs.list())).forEach(sayOnce);
        // Pomade opens the tabs of its last run again after the backend may have connected.
        await screens.connected(host, (startId) => {
          row.ready(startId);
          follow();
          ended.ready();
          void sayWhoIsLeft().catch((error: unknown) => say(`the tabs were not read: ${String(error)}`));
        });
        await row.connected(host);
        await reports.connected(host);
        await browsers.connected(host);
        for (const event of ["project.updated", "project.created", "project.removed", "project.renamed"] as const) await host.events.subscribe(event, follow);
        follow();
        say("connected to Pomade; the crew works in its own sessions");
        await sayWhoIsLeft();
      },
      onDisconnect() {
        connected = undefined;
        working.connected(undefined);
        sessions.connected(undefined);
        files.connected(undefined);
        screens.away();
        row.away();
        void reports.connected(undefined);
        void browsers.connected(undefined);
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
    agent.stop();
    ended.stop();
    files.stop();
    screens.stop();
    mate.stop();
    firstMate.stop();
    written.stop();
    reports.stop();
    setTimeout(() => process.exit(0), STOP_WITHIN_MS).unref();
    void engines.stop().finally(() => process.exit(0));
  };
  // Not `once`: a package in the engine (signal-exit) ends the process by the signal when it finds no listener but its own.
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
