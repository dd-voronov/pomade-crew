// Keeps an engine's list of projects in step with Pomade's: the projects of its group, each under its Pomade name and in
// its folder. A project that left the group stays on the list while tasks are planned or at work there, which end with
// the Group Leader they have, and takes no new ones; then it is taken off. What cannot be done now is tried again. A
// project's delivery and rigor are those of its `.crew/settings.json` (`projectSettings.ts`), which is looked at now and then.
// An engine with a project that lands through GitHub gets its sign-in here too.

import { mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import type { Engine } from "../../engine/contract.ts";
import type { GroupProject } from "../../groups/api.ts";
import { type CrewSettings, settingsText } from "../crewFolder.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { signInThroughGh } from "./githubSignIn.ts";
import { inStepWithFile } from "./projectSettings.ts";

const RETRY_MS = 30_000;
/** How often the projects' settings files are looked at. */
const LOOK_MS = 10_000;
/** Stands for the sign-in among what waits. */
const GITHUB = "github.com";

/** What is read of the engine's own view of a project. */
type Repo = { id: string; name: string; path: string; kind: "project" | "personal" | "folder"; delivery: string; rigor?: string };
/** A project of Pomade's as the engine has it. `settings`: what its `.crew/` and the engine both had last. */
type Entry = { repoId: string; name: string; path: string; settings?: Partial<CrewSettings> | undefined };

export type GroupProjectsOptions = {
  workspace: string;
  /** Which of the engine's projects is which of Pomade's. */
  file: string;
  /** The group's projects now. */
  projects: () => readonly GroupProject[];
  /** The name of the other group that has this project now. */
  groupOf: (projectId: string) => string | undefined;
  /** Why a folder has no git repository of its own. */
  withoutGit: (path: string) => Promise<string | undefined>;
  say: (words: string) => void;
  retryMs?: number;
  lookMs?: number;
};

export type GroupProjects = {
  attach: (engine: Pick<Engine, "ask">) => void;
  /** Brings the engine's list to what Pomade has now. Never rejects. */
  settle: () => Promise<void>;
  /** Each of the group's projects has been in the engine's list. */
  isListed: () => boolean;
  /** The task key a project that is about to come gets, or the engine's project it joins. */
  expect: (path: string, place: { key?: string | undefined; project?: string | undefined }) => void;
  has: (path: string) => boolean;
  /** Pomade's id of an engine's project, also of one that left the group. */
  idOf: (repoId: string) => string | undefined;
  closed: (path: string) => string | undefined;
  stop: () => void;
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const isFolder = (path: string): boolean => whenThere(() => statSync(path))?.isDirectory() === true;

/** The engine names a folder after each project, in letters and digits of ASCII, `.`, `_` and `-`. */
export function engineName({ name, root }: Pick<GroupProject, "name" | "root">): string {
  const plain = (words: string): string => words.replace(/[^\w.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return plain(name) || plain(basename(root)) || "project";
}

function read(file: string, say: (words: string) => void): Map<string, Entry> {
  try {
    const kept = whenThere(() => readFileSync(file, "utf8"));
    return new Map(Object.entries(kept === undefined ? {} : (JSON.parse(kept) as { projects: Record<string, Entry> }).projects));
  } catch (error) {
    // Each is found again by its folder.
    say(`${basename(file)} could not be read: ${reasonOf(error)}`);
    return new Map();
  }
}

export function groupProjects({ workspace, file, projects, groupOf, withoutGit, say, retryMs = RETRY_MS, lookMs = LOOK_MS }: GroupProjectsOptions): GroupProjects {
  const entries = read(file, say);
  const expected = new Map<string, { key?: string | undefined; project?: string | undefined }>();
  let engine: Pick<Engine, "ask"> | undefined;
  let repos: Repo[] = [];
  let stopped = false;
  const hasStopped = (): boolean => stopped;
  let work: Promise<void> | undefined;
  let isAskedAgain = false;
  let retry: NodeJS.Timeout | undefined;
  const wantsMore = (): boolean => isAskedAgain && !stopped;
  /** What was said of a project last, so that a retry says nothing twice. */
  const said = new Map<string, string>();
  const saidOfSettings = new Map<string, string>();

  const pathOf = ({ root }: GroupProject): string => join(workspace, root);
  const keep = (projectId: string, entry: Entry): void => {
    if (isDeepStrictEqual(entries.get(projectId), entry)) return;
    entries.set(projectId, entry);
    save();
  };
  const save = (): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeWhole(file, `${JSON.stringify({ projects: Object.fromEntries(entries) }, null, 2)}\n`);
  };
  const ask = async <Answer>(request: string, ...args: unknown[]): Promise<Answer> => {
    if (!engine) throw new Error("the engine does not run");
    return (await engine.ask(request, args)) as Answer;
  };
  const isBusy = async (repoId: string): Promise<boolean> => (await ask<{ tasks: unknown[] }>("inf:repos:removal", repoId)).tasks.length > 0;
  /** `name`, or the first after it that no other project of the engine has. */
  const freeName = (name: string, repoId: string): string => {
    const taken = new Set(repos.flatMap((repo) => (repo.id === repoId ? [] : [repo.name.toLowerCase()])));
    let free = name;
    for (let next = 2; taken.has(free.toLowerCase()); next++) free = `${name}-${next}`;
    return free;
  };

  const add = async (project: GroupProject): Promise<Repo> => {
    const path = pathOf(project);
    const { repo } = await ask<{ repo: Repo }>("inf:repos:setup", { kind: "adopt", path, name: engineName(project), ...expected.get(path) });
    if (repo.path !== path) throw new Error(`the engine has its folder as part of ${repo.name}`);
    expected.delete(path);
    return repo;
  };

  /** One without a repository ships nothing, so the engine keeps no settings of it. */
  const settingsOf = async (repo: Repo, last: Partial<CrewSettings> | undefined): Promise<Partial<CrewSettings> | undefined> => {
    if (repo.kind !== "project") return last;
    return inStepWithFile(repo.path, repo, last, {
      configure: (changes) => ask("inf:repos:configure", repo.id, changes),
      say: (words) => {
        if (saidOfSettings.get(repo.id) !== words) say(`${repo.name}: ${words}`);
        saidOfSettings.set(repo.id, words);
      },
    });
  };
  /** The settings files as they were read last. */
  let looked = "";
  const filesNow = (): string => JSON.stringify(projects().map((project) => settingsText(pathOf(project)) ?? null));
  const looking = setInterval(() => {
    if (engine && !work && filesNow() !== looked) void settle();
  }, lookMs).unref();

  /** Brings one project's entry to what Pomade has. False when it waits for something. */
  const follow = async (project: GroupProject): Promise<boolean> => {
    const path = pathOf(project);
    if (!isFolder(path)) throw new Error(`its folder ${project.root} is not there`);
    let repo = repos.find(({ id }) => id === entries.get(project.id)?.repoId) ?? repos.find((each) => each.path === path);
    if (repo && (repo.kind === "folder") !== ((await withoutGit(path)) !== undefined)) {
      // It got a repository of its own, or lost it: the engine knows one kind of project from the other for good.
      if (await isBusy(repo.id)) return false;
      await ask("inf:repos:remove", repo.id);
      repo = undefined;
    }
    if (!repo) {
      repo = await add(project);
      keep(project.id, { repoId: repo.id, name: project.name, path });
    }
    if (repo.path !== path) {
      if (await isBusy(repo.id)) return false;
      await ask("inf:repos:configure", repo.id, { path });
    }
    const known = entries.get(project.id);
    const name = freeName(engineName(project), repo.id);
    if (known?.name !== project.name && repo.name !== name) await ask("inf:repos:configure", repo.id, { name });
    const now = { repoId: repo.id, name: project.name, path };
    const entryWith = (settings: Entry["settings"]): Entry => ({ ...now, ...(settings ? { settings } : {}) });
    keep(project.id, entryWith(known?.settings));
    keep(project.id, entryWith(await settingsOf({ ...repo, path }, known?.settings)));
    return true;
  };

  const once = async (): Promise<void> => {
    looked = filesNow();
    const waits = new Set<string>();
    const each = async (key: string, name: string, step: () => Promise<boolean>): Promise<void> => {
      if (stopped) return;
      try {
        repos = await ask<Repo[]>("inf:repos:list");
        if (!(await step())) waits.add(key);
        said.delete(key);
      } catch (error) {
        waits.add(key);
        const words = `${name} is not in step with Pomade yet: ${reasonOf(error)}`;
        if (!hasStopped() && said.get(key) !== words) say(words);
        said.set(key, words);
      }
    };
    const wanted = projects();
    const has = (id: string): boolean => wanted.some((project) => project.id === id);
    /** Takes off what no project of the group stands for. */
    const takeOff = async (): Promise<void> => {
      for (const repo of repos) {
        if (repo.kind === "personal" || wanted.some((project) => pathOf(project) === repo.path || entries.get(project.id)?.repoId === repo.id)) continue;
        await each(repo.id, repo.name, async () => {
          if (await isBusy(repo.id)) return false;
          await ask("inf:repos:remove", repo.id);
          return true;
        });
      }
    };
    await each("", "The list", () => Promise.resolve(true));
    // First those that left, whose names are free then.
    await takeOff();
    for (const project of wanted) await each(project.id, project.name, () => follow(project));
    await each("", "The list", () => Promise.resolve(true));
    if (!hasStopped() && repos.some(({ kind, delivery }) => kind === "project" && delivery !== "local-only")) {
      const why = await signInThroughGh(ask).catch(reasonOf);
      if (why !== undefined) waits.add(GITHUB);
      if (why !== undefined && !hasStopped() && said.get(GITHUB) !== why) say(`no pull request can be opened yet: ${why}`);
      if (why === undefined) said.delete(GITHUB);
      else said.set(GITHUB, why);
    }
    const gone = [...entries].filter(([id, { repoId }]) => !has(id) && !repos.some((repo) => repo.id === repoId));
    for (const [id] of gone) entries.delete(id);
    if (gone.length > 0) save();
    clearTimeout(retry);
    if (waits.size > 0 && !hasStopped()) retry = setTimeout(() => void settle(), retryMs).unref();
  };

  const settle = async (): Promise<void> => {
    if (!engine || stopped) return;
    if (work) {
      isAskedAgain = true;
      return work;
    }
    const run = async (): Promise<void> => {
      isAskedAgain = false;
      await once();
      if (wantsMore()) await run();
      else work = undefined;
    };
    work = run().catch((error: unknown) => {
      work = undefined;
      say(`the projects were not brought in step: ${reasonOf(error)}`);
    });
    await work;
  };

  return {
    attach: (given) => void (engine = given),
    settle,
    isListed: () => projects().every(({ id }) => entries.has(id)),
    expect: (path, { key, project }) => void expected.set(path, { ...(key === undefined ? {} : { key }), ...(project === undefined ? {} : { project }) }),
    has: (path) => repos.some((repo) => repo.path === path),
    idOf: (repoId) => [...entries].find(([, entry]) => entry.repoId === repoId)?.[0],
    closed(path) {
      const wanted = projects();
      if (wanted.some((project) => pathOf(project) === path)) return undefined;
      const id = [...entries].find(([, entry]) => entry.path === path)?.[0];
      const moved = wanted.find((project) => project.id === id);
      if (moved) return `Its folder is ${moved.root} now. New work starts there once the tasks at work in the old folder are done.`;
      const group = id === undefined ? undefined : groupOf(id);
      const where = group === undefined ? "It is not among your group's projects in Pomade any more." : `The captain moved it to the group ${group}, whose first mate has its new work.`;
      return `${where} What is at work there goes on with you until it is done; nothing new starts, so drop what is only planned.`;
    },
    stop() {
      stopped = true;
      clearInterval(looking);
      clearTimeout(retry);
    },
  };
}
