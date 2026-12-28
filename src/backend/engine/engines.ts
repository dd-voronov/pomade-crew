// One engine for each top-level group, all in the backend's process. They start one after the other, so a start's
// memory and processor time are one group's. A group that is gone has its engine stopped; its data stays. Each engine reads
// its group's standing directions from Crew's files, and hears when they changed.

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { EngineState } from "../../engine/api.ts";
import type { Engine, EngineAtWork, EngineCardChoices, EngineFolders, EngineLimit, EngineLooks, EnginePassedRequests, EngineRunbooks, EngineStart, EngineTexts, LaneHeld, StartEngine, WaitingLane } from "../../engine/contract.ts";
import { LEFT_OUT } from "../../engine/leftOut.ts";
import type { Group } from "../../groups/api.ts";
import { DIRECTIONS_FILE, listPathOf } from "../directionLists.ts";
import { type Git, gitOf } from "../git.ts";
import { macHours } from "../macClock.ts";
import { accessFolderOf } from "../projectAccess.ts";
import { whenThere } from "../taskFiles.ts";
import { watchFolder } from "../watchFolder.ts";
import { AGENT_FOLDER } from "./agentFolder.ts";
import type { CrewBrowsers } from "./browsers.ts";
import { clearedLanding, type Clearing, engineClearing } from "./clearing.ts";
import { crewPlaces } from "./crewPlaces.ts";
import { groupDirections, type GroupDirections } from "./directions.ts";
import { type FolderChanges, folderChanges } from "./folderChanges.ts";
import { groupLinks } from "./groupLinks.ts";
import { engineLanding } from "./landing.ts";
import { limitSetting, type LimitSettings } from "./limits.ts";
import type { MergeAloneChoice } from "./mergeAlone.ts";
import { mergeRules } from "./mergeRules.ts";
import { type EngineNewProjects, engineNewProjects, type EngineNewProjectsOptions } from "./newProjects.ts";
import { ENGINES_FOLDER } from "./offWay.ts";
import { programRules } from "./programRules.ts";
import { type GroupPrograms, groupPrograms } from "./programs.ts";
import { groupProjects, type GroupProjects } from "./projects.ts";
import { type ReadOnlyLock, readOnlyLock, realOf } from "./readOnlyFolders.ts";
import { type GroupHold, groupHold } from "./restartHolds.ts";
import { specialistLock } from "./specialistLock.ts";
import type { Specialists } from "./specialists.ts";

/** In a group's folder there. Pomade neither searches nor watches a `.pomade` folder, wherever it lies. */
const DATA = ".pomade/data";
const COPIES = ".pomade/worktrees";
/** Its presence tells Pomade that the folder belongs to an app, which keeps it off the list of agents. */
const APP_FOLDER_FILE = ".app-folder";
/** In the engine's data, which goes with the group's work. */
const HOLD_FILE = "crew-restart.json";
const PROJECTS_FILE = "crew-projects.json";
const PRESSES_FILE = "crew-new-projects.json";
const PROGRAMS_FILE = "crew-programs.json";
const LINKS_FILE = "crew-links.json";

/** The looks that keep a waiting crewmate's cache warm, about four hours: none once the account is this near a limit. */
const LOOKS: EngineLooks = { forCaptain: true, restAtUse: 0.9 };
/** An engine has this long to stop by itself, and its `claude` programs as long again to go. Pomade gives a backend ten seconds in all. */
const STOP_WITHIN_MS = 4000;
const GONE_WITHIN_MS = 2000;

type Kept = { group: Group; directions: GroupDirections; projects?: { list: GroupProjects; added: EngineNewProjects } | undefined; hold?: GroupHold; programs?: GroupPrograms; limits?: ReturnType<LimitSettings["forEngine"]>; clearing?: Clearing; lock?: ReadOnlyLock; changes?: FolderChanges; engine?: Engine; failed?: string };

/** A group whose engine runs, for what the screens show of it. */
export type RunningGroup = {
  group: Group;
  engine: Pick<Engine, "ask" | "cards" | "crew" | "holding" | "records" | "sessions">;
  /** The lanes that wait for the Owner. */
  waiting: () => WaitingLane[];
  /** Pomade's id of one of the engine's projects. */
  projectOf: (repoId: string) => string | undefined;
  /** The processes that work in one of its Claude sessions now. */
  pidsOf: (session: string) => number[];
  /** The engine's data folder, from the workspace's. */
  data: string;
  /** The copies of private files that are out of a task's branch, or in it on the Owner's word. */
  leftOut: Clearing["leftOut"];
  /** The Owner's Continue: one lane, or without one the group's. */
  goOn: (lane?: string) => void;
  /** Their Pause and Stop. False when the group has no such lane. */
  halt: (as: LaneHeld, lane?: string) => boolean;
};

export type EnginesOptions = {
  workspace: string;
  version: string;
  /** Loads the engine's code, at the first group that needs it. */
  load: () => Promise<StartEngine>;
  /** What the agents of a group are given to read of Crew's own. */
  textsOf: (groupId: string) => EngineTexts;
  /** Pomade's present run (`runsOf`), known before the first group is. */
  pomadeRun: () => string;
  /** The requests the workspace's First Mate brings a group; undefined: none can come. */
  passedOf?: (groupId: string) => EnginePassedRequests | undefined;
  /** What Crew does itself on a press on a group's cards. */
  cardsOf?: (groupId: string) => EngineCardChoices;
  /** A list of standing directions may have changed. */
  directionsChanged?: () => void;
  /** What an engine asks of a project's folder. */
  folders?: EngineFolders;
  /** Pomade's projects, which the engines' lists follow; without it each engine keeps a list of its own. */
  projects?: Pick<EngineNewProjectsOptions, "host" | "list"> & {
    git: EngineNewProjectsOptions["git"] & Pick<Git, "main">;
    /** Reads Pomade's groups and has the engines `follow` them. */
    follow: () => Promise<void>;
  };
  /** What all engines take from the crew's own agent. */
  agent?: Pick<EngineStart, "instructions" | "models" | "documents">;
  /** The Owner's specialists; without them no group has any. */
  specialists?: Pick<Specialists, "ofGroup">;
  /** The Owner's limits; without them each engine keeps its own, but for the most crewmates at work. */
  limits?: Pick<LimitSettings, "forEngine" | "onChange">;
  /** The runbooks' switches and the Owner's own runbooks. */
  runbooks?: () => EngineRunbooks;
  /** An engine runs, and nobody else knows of it yet. */
  started?: (groupId: string, engine: Pick<Engine, "sessions">) => Promise<void>;
  /** The one account: hears what any group's session was told, and says what stands for an engine that starts. */
  account?: { heard: (limit: EngineLimit) => void; standing: () => EngineLimit[] };
  /** What each group merges into main without the Owner; without it, nothing. */
  mergeAlone?: Pick<MergeAloneChoice, "of" | "files">;
  /** The crewmates' web pages. */
  browsers?: Pick<CrewBrowsers, "ofGroup" | "stopped" | "gone">;
  /** Hears who works in a group, and `undefined` once its engine ended. */
  atWork?: (group: () => Group, now: EngineAtWork | undefined) => void;
  /** Hears what a group's engine tells its views, and `HOLDS_NEWS`, `STARTED_NEWS`, `FAILED_NEWS`, `ENDED_NEWS` and `PROGRAMS_NEWS` of Crew's own. */
  news?: (groupId: string, channel: string, payload: unknown) => void;
  /** How long a group's start waits for a project that is new to its engine. */
  listedMs?: number;
  say: (words: string) => void;
};

/** The Owner paused, stopped or sent on something of the group. */
export const HOLDS_NEWS = "crew:holds";
/** Ends the `claude` programs that engines of a killed backend left, with no engine started. */
export async function endLeftPrograms(workspace: string, say: (words: string) => void): Promise<void> {
  const all = join(workspace, ENGINES_FOLDER);
  for (const name of whenThere(() => readdirSync(all)) ?? []) {
    const file = join(all, name, DATA, PROGRAMS_FILE);
    if (existsSync(file)) await groupPrograms({ file, say }).endLeft();
  }
}

export const STARTED_NEWS = "crew:started";
export const ENDED_NEWS = "crew:ended";
/** The group's engine could not be started. */
export const FAILED_NEWS = "crew:failed";
/** A `claude` of the group began or ended. */
export const PROGRAMS_NEWS = "crew:programs";

export type Engines = {
  /** Starts and stops engines until they are those of `groups`. */
  follow: (groups: readonly Group[]) => Promise<void>;
  states: () => EngineState[];
  /** The engine that runs for a group. */
  engineOf: (groupId: string) => { group: Group; engine: Pick<Engine, "ask" | "sessions" | "cards">; clearing: Pick<Clearing, "leftOut" | "putBack" | "leaveOut">; lock: ReadOnlyLock } | undefined;
  /** The groups whose engine runs, in Pomade's order. */
  running: () => RunningGroup[];
  /** The Owner's Continue: one lane of a group, a group, or all. False when no such engine runs. */
  goOn: (groupId?: string, lane?: string) => boolean;
  /** Their Pause and Stop, the same way. False also when the group has no such lane. */
  halt: (as: LaneHeld, groupId?: string, lane?: string) => boolean;
  /** Asks one engine that runs what all of them answer alike; undefined when none does. */
  ask: (request: string, args: readonly unknown[]) => Promise<unknown> | undefined;
  /** The standing directions were changed by the Owner's hand. */
  rereadDirections: () => void;
  /** The Owner chose what the crew may do in a project. The locks are what they chose when it ends. */
  accessChanged: () => Promise<void>;
  /** Another login is in the crew's folder, or none. */
  loginReplaced: () => void;
  /** Nothing begins any more in any engine, or may again: Crew looks whether it may end. */
  freeze: (isFrozen: boolean) => void;
  stop: () => Promise<void>;
};

const LISTED_MS = 3000;

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function enginesOf({ workspace, version, load, textsOf, pomadeRun, passedOf, cardsOf, directionsChanged: tellDirections, folders, projects, agent, specialists, limits, runbooks, account, mergeAlone, browsers, atWork, started, news, listedMs = LISTED_MS, say }: EnginesOptions): Engines {
  const kept = new Map<string, Kept>();
  let order: readonly string[] | undefined;
  const git = projects?.git ?? gitOf();
  const rules = programRules(workspace, say);
  let stopped = false;
  let work: Promise<void> = Promise.resolve();
  let loaded: Promise<StartEngine> | undefined;

  const links = groupLinks({ groups: () => order?.flatMap((id) => kept.get(id) ?? []).map(({ group, engine }) => ({ id: group.id, name: group.name, engine })), say });
  const places = crewPlaces(limitSetting(workspace, "crewmates", say));
  const unlimited = limits?.onChange(places.limitChanged);

  const folderOf = (groupId: string): string => {
    const all = join(workspace, ENGINES_FOLDER);
    mkdirSync(all, { recursive: true });
    // Databases and working copies, which a workspace that is a git repository must not take in.
    writeFileSync(join(all, ".gitignore"), "*\n");
    return join(all, groupId);
  };

  /** The crew's Claude Code folder, one for all groups. */
  const agentFolder = (): string => {
    const folder = join(workspace, AGENT_FOLDER);
    mkdirSync(folder, { recursive: true });
    const mark = join(folder, APP_FOLDER_FILE);
    if (!existsSync(mark)) writeFileSync(mark, "");
    return folder;
  };

  const directionsChanged = (): void => {
    for (const { directions } of kept.values()) directions.changed();
    tellDirections?.();
  };
  let watching: { stop(): void } | undefined;
  let watchingAccess: { stop(): void } | undefined;
  /** Follows the lists of every group, each in a folder of its own below the common one, and Crew's record of them. */
  const watchLists = (): void => {
    // The Owner's choices come with the workspace from another Mac too.
    watchingAccess ??= watchFolder(accessFolderOf(workspace), {
      heard: () => true,
      read() {
        for (const { lock } of kept.values()) void lock?.refresh();
      },
    });
    watching ??= watchFolder(join(workspace, dirname(listPathOf(null))), {
      heard: (path) => path === null || basename(path) === DIRECTIONS_FILE || (path.startsWith("directions/") && path.endsWith(".jsonl")),
      read: directionsChanged,
    });
  };

  /** Crew's hand in the list of projects of one group's engine. */
  const projectsOf = (each: Kept, dataDir: string, say: (words: string) => void): Kept["projects"] => {
    if (!projects) return undefined;
    const { git, host, list: listed, follow } = projects;
    const list = groupProjects({
      workspace,
      file: join(dataDir, PROJECTS_FILE),
      projects: () => each.group.projects,
      groupOf: (projectId) => [...kept.values()].find(({ group }) => group !== each.group && group.projects.some(({ id }) => id === projectId))?.group.name,
      withoutGit: (path) => git.repoProblem(path),
      say,
    });
    const followed = async (): Promise<void> => {
      await follow();
      await list.settle();
    };
    return { list, added: engineNewProjects({ workspace, groupId: each.group.id, file: join(dataDir, PRESSES_FILE), git, host, list: listed, follow: followed, engine: list, say }) };
  };

  const end = async (each: Kept): Promise<void> => {
    links.ended(each.group.id);
    each.directions.close();
    each.projects?.list.stop();
    each.projects?.added.stop();
    each.lock?.stop();
    each.limits?.end();
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([each.engine?.stop(), new Promise((_, reject) => (late = setTimeout(() => reject(new Error(`not within ${STOP_WITHIN_MS} ms`)), STOP_WITHIN_MS)))]);
    } catch (error) {
      say(`${each.group.name}: the engine did not stop cleanly: ${reasonOf(error)}`);
    }
    clearTimeout(late);
    await each.programs?.end(GONE_WITHIN_MS);
    places.heard(each.group.id, undefined);
    atWork?.(() => each.group, undefined);
    news?.(each.group.id, ENDED_NEWS, undefined);
  };

  /** What one group's session was told holds for the others: they work on the same account. */
  const heard = (from: Kept, limit: EngineLimit): void => {
    account?.heard(limit);
    for (const each of kept.values()) if (each !== from) each.engine?.account?.hear(limit);
  };

  const start = async (each: Kept): Promise<void> => {
    const { id, name } = each.group;
    const since = Date.now();
    try {
      const startEngine = await (loaded ??= load());
      const folder = folderOf(id);
      const dataDir = join(folder, DATA);
      const told = (words: string): void => say(`${name}: ${words}`);
      const hold = groupHold({ file: join(dataDir, HOLD_FILE), pomadeRun: pomadeRun(), say: told });
      const clearing = (each.clearing = engineClearing({ state: join(dataDir, "left-out"), workspace, git }));
      const lock = (each.lock = readOnlyLock({ workspace, engineFolder: folder, state: join(dataDir, "read-only"), closed: mergeAlone?.files(id) ?? [], projects: () => each.group.projects, git, opened: () => places.look(id), say: told }));
      // Before anybody works.
      await lock.refresh();
      const nameOf = (path: string): string => each.group.projects.find(({ root }) => realOf(join(workspace, root)) === realOf(path))?.name ?? basename(path);
      const changes = (each.changes = folderChanges({ folders: lock.folders, isUnlockedIn: lock.isUnlockedIn, nameOf, tell: (note) => each.engine?.note(note), say: told }));
      const landing = clearedLanding(engineLanding({ state: join(dataDir, "landings"), say: told }), clearing, (repo) => (lock.lockOf(repo) === undefined ? undefined : "The project is read-only for the crew, so nothing lands there. Open it for work first."));
      const programs = (each.programs = groupPrograms({ file: join(dataDir, PROGRAMS_FILE), changed: () => news?.(id, PROGRAMS_NEWS, undefined), say: told }));
      await programs.endLeft();
      each.projects = projectsOf(each, dataDir, told);
      const { list, added } = each.projects ?? {};
      if (limits) each.limits = limits.forEngine(() => each.group.name);
      const root = (way: string): string => join(workspace, way);
      const specialistPlaces = specialistLock({
        workspace,
        state: join(dataDir, "specialists"),
        // The group's other projects, what of them is read-only, and what is Crew's or an agent's own.
        closed: () => [...each.group.projects.map((project) => root(project.root)), ...lock.folders().map(({ path }) => path), root("Agents"), root("Apps"), folder],
      });
      const passedRequests = passedOf?.(id);
      const engine = await startEngine({ dataDir, copiesDir: join(folder, COPIES), claudeFolder: agentFolder(), version, texts: textsOf(id), directions: each.directions, mergeRules: mergeRules(each.directions, () => mergeAlone?.of(id) ?? "nothing"), ...(cardsOf ? { cardChoices: cardsOf(id) } : {}), outsideWaits: links.of(id, join(dataDir, LINKS_FILE)), ...(passedRequests ? { passedRequests } : {}), crewPlaces: places.of(id), restartHold: hold, landing, clearing: clearing.clear, pushes: true, readOnly: { lockOf: lock.lockOf, shellLock: lock.shellLock }, leftOut: LEFT_OUT, ...(folders ? { folders } : {}), ...(list && added ? { projects: { ...added, closed: list.closed } } : {}), ...agent, ...(specialists ? { specialists: specialists.ofGroup(id, specialistPlaces) } : {}), ...(each.limits ? { limits: each.limits } : {}), ...(runbooks ? { runbooks: runbooks() } : {}), ...(account ? { account: { heard: (limit) => heard(each, limit) } } : {}), atWork: (now) => {
        places.heard(id, now);
        changes.heard(now);
        atWork?.(() => each.group, now);
      }, ...(browsers ? { browsers: browsers.ofGroup(() => each.group) } : {}), quietLooks: LOOKS, hourCycle: macHours, programs, programRules: rules, say: told });
      for (const limit of account?.standing() ?? []) engine.account?.hear(limit);
      await started?.(id, engine);
      list?.attach(engine);
      const listed = list?.settle();
      // A Group Leader that is written to before its engine knows the group's projects would start nothing.
      if (listed && !list?.isListed()) await Promise.race([listed, new Promise((resolve) => setTimeout(resolve, listedMs).unref())]);
      each.engine = engine;
      engine.onNews((channel, payload) => {
        news?.(id, channel, payload);
        links.changed();
        // The Owner or the Group Leader changed a project's settings, which its `.crew/` has too.
        if (channel === "inf:event" && (payload as { type?: unknown } | null)?.type === "repo_configured") void each.projects?.list.settle();
      });
      each.hold = hold;
      news?.(id, STARTED_NEWS, undefined);
      links.look();
      say(`${name}: the engine started in ${Date.now() - since} ms`);
    } catch (error) {
      each.failed = reasonOf(error);
      each.limits?.end();
      await each.programs?.end(0);
      each.directions.close();
      news?.(id, FAILED_NEWS, undefined);
      say(`${name}: the engine did not start: ${each.failed}`);
    }
  };

  /** Brings what runs to what is wanted, a group at a time. */
  const settle = async (): Promise<void> => {
    for (const [id, each] of [...kept]) {
      if (order?.includes(id) && !stopped) continue;
      kept.delete(id);
      await end(each);
      // At a stop of Crew's they stay: it may be back within the minute that Pomade keeps them.
      if (!stopped) browsers?.gone(id);
    }
    // What waited for a group that is gone.
    links.look();
    for (const each of kept.values()) if (!stopped && !each.engine && each.failed === undefined) await start(each);
    // A stop that came while the last one started finds it here.
    if (stopped && kept.size > 0) await settle();
  };

  const next = (): Promise<void> => (work = work.then(settle));

  const goOn = (groupId?: string, lane?: string): boolean => {
    const chosen = [...kept.values()].filter(({ group, engine }) => engine && (groupId === undefined || group.id === groupId));
    for (const { group, hold } of chosen) {
      hold?.goOn(lane);
      news?.(group.id, HOLDS_NEWS, undefined);
    }
    return groupId === undefined || chosen.length > 0;
  };
  const halt = (as: LaneHeld, groupId?: string, lane?: string): boolean => {
    const chosen = [...kept.values()].filter(({ group, engine }) => engine && (groupId === undefined || group.id === groupId));
    const done = chosen.filter(({ hold }) => hold?.halt(as, lane) ?? false);
    if (as === "stopped") for (const { group } of done) browsers?.stopped(group.id, lane);
    for (const { group } of chosen) news?.(group.id, HOLDS_NEWS, undefined);
    return groupId === undefined || done.length > 0;
  };

  return {
    follow(groups) {
      if (stopped) return work;
      order = groups.map(({ id }) => id);
      if (groups.length > 0) watchLists();
      for (const group of groups) {
        const each = kept.get(group.id);
        if (each) {
          each.group = group;
          // A line may name a project that came or went.
          each.directions.changed();
          void each.projects?.list.settle();
          void each.lock?.refresh();
          continue;
        }
        const made: Kept = { group, directions: groupDirections({ workspace, group: () => made.group, say: (words) => say(`${made.group.name}: ${words}`) }) };
        kept.set(group.id, made);
      }
      return next();
    },
    states: () =>
      (order ?? []).flatMap((id): EngineState[] => {
        const each = kept.get(id);
        if (!each) return [];
        const { group, hold, engine, failed } = each;
        const named = { groupId: group.id, name: group.name };
        if (failed !== undefined) return [{ ...named, status: "failed", reason: failed }];
        return [engine ? { ...named, status: "running", waiting: hold?.waiting() ?? [], ...engine.facts() } : { ...named, status: "starting" }];
      }),
    engineOf(groupId) {
      const { group, engine, clearing, lock } = kept.get(groupId) ?? {};
      return group && engine && clearing && lock && { group, engine, clearing, lock };
    },
    ask: (request, args) => [...kept.values()].find(({ engine }) => engine)?.engine?.ask(request, args),
    rereadDirections: directionsChanged,
    async accessChanged() {
      await Promise.all([...kept.values()].flatMap(({ lock }) => lock?.refresh() ?? []));
    },
    running: () =>
      (order ?? []).flatMap((id): RunningGroup[] => {
        const { group, engine, hold, projects: known, programs, clearing } = kept.get(id) ?? {};
        return group && engine ? [{ group, engine, waiting: () => hold?.waiting() ?? [], projectOf: (repoId) => known?.list.idOf(repoId), pidsOf: (session) => programs?.pidsOf(session) ?? [], data: `${ENGINES_FOLDER}/${id}/${DATA}`, leftOut: (task) => clearing?.leftOut(task) ?? [], goOn: (lane) => void goOn(id, lane), halt: (as, lane) => halt(as, id, lane) }] : [];
      }),
    goOn,
    halt,
    loginReplaced() {
      for (const { group, engine } of kept.values()) engine?.account?.loginReplaced().catch((error: unknown) => say(`${group.name}: the new login was not taken: ${reasonOf(error)}`));
    },
    freeze(isFrozen) {
      for (const { hold } of kept.values()) hold?.freeze(isFrozen);
    },
    async stop() {
      stopped = true;
      watching?.stop();
      unlimited?.();
      links.stop();
      watchingAccess?.stop();
      // Those that run end together: Pomade gives its apps few seconds.
      const running = [...kept.values()].filter(({ engine }) => engine);
      for (const { group } of running) kept.delete(group.id);
      await Promise.all(running.map(end));
      await next();
    },
  };
}
