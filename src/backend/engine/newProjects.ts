// A project the first mate of a group with an engine asks for: Crew looks at the folder when the engine writes its card,
// and has Pomade make the project after the Owner's press, in that group and nowhere else. The press is kept in a file
// until the engine has told the first mate what came of it, so a stop in between loses nothing. Whether Pomade did what
// nobody heard the answer to is told by looking: it has one project of a folder.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { checkProjectCreateParams, projectCreateRefusal, sameProjectKey } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { EngineProjectAsk, EngineProjectPress, EngineProjects } from "../../engine/contract.ts";
import type { GroupList, GroupProject } from "../../groups/api.ts";
import { gitWords, pomadeRefused, PROBLEMS } from "../../projects/texts.ts";
import { readSettings } from "../crewFolder.ts";
import type { Git } from "../git.ts";
import { projectFolderProblem } from "../projectFolder.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

const NAME_MAX = 80;
/** A line break, or a character that would make what the card shows differ from what is made. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const RETRY_MS = 10_000;
/** How often Crew looks for a project whose folder is there after an answer it did not hear: Pomade may still be at it. */
const LOOKS = 3;

export type EngineNewProjectsOptions = {
  workspace: string;
  groupId: string;
  /** Where the presses are kept. */
  file: string;
  git: Pick<Git, "repoProblem" | "trackedBy">;
  /** Pomade; undefined while it is away. */
  host: () => { project: Pick<HostClient["project"], "create"> } | undefined;
  /** Pomade's groups and projects now. */
  list: () => Promise<GroupList>;
  /** Reads Pomade's list and brings the engine's in step with it. */
  follow: () => Promise<void>;
  /** The engine's list, as `projects.ts` keeps it. */
  engine: { expect: (path: string, place: Pick<EngineProjectAsk, "key" | "project">) => void; has: (path: string) => boolean };
  say: (words: string) => void;
  retryMs?: number;
};

export type EngineNewProjects = Pick<EngineProjects, "check" | "create" | "pressed" | "unfinished" | "words"> & { stop: () => void };

const WORDS: EngineProjects["words"] = {
  setup:
    "Propose a project at any time, on the captain's message, a crewmate's report or your own judgment. A project is a folder of the captain's workspace, kept in Pomade: app_change checks it, changes nothing, and puts up the captain's setup card; only their press there has Pomade make it, in your group. Pass kind adopt with path, from the workspace's folder, such as Projects/quizlab. A folder that is not there is made with the project; one that is there becomes a project as it stands. name is what the captain sees in Pomade; without it the folder's name is taken. git says whether a folder without a repository of its own gets one: a new folder does unless you pass false, one that is there does only if you pass true. In a project without git a crewmate works in the folder itself, once the captain opened it for work. Kinds clone and init are not for projects here. Pass key (2-4 letters or digits) only when the captain chose the task key. Suggest delivery, autonomy and rigor only when you know them, and pass work, a few words, whenever the captain's ask names work to start once the project is there. For 2 to 24 projects on one card pass kind batch with projects and one shared work. You hear once how they answered.",
  fixed: "The list of projects is Pomade's: only the captain removes a project there, renames it, moves its folder or puts it in another group, and yours follows by itself. Tell them where to do it: in Pomade's Projects panel.",
};

export function engineNewProjects({ workspace, groupId, file, git, host, list, follow, engine, say, retryMs = RETRY_MS }: EngineNewProjectsOptions): EngineNewProjects {
  let stopped = false;
  const waiting = new Set<NodeJS.Timeout>();
  let presses: EngineProjectPress[] = [];
  try {
    presses = JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "[]") as EngineProjectPress[];
  } catch (error) {
    say(`${basename(file)} could not be read, so a project the Owner confirmed may be missing: ${String(error)}`);
  }
  const save = (): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeWhole(file, `${JSON.stringify(presses, null, 2)}\n`);
  };

  /** A path as an agent says it, from the workspace's folder. */
  const named = (path: string): string => {
    const said = path.trim();
    return said === workspace || said.startsWith(`${workspace}/`) ? said.slice(workspace.length + 1) : said;
  };
  const at = (all: readonly GroupProject[], path: string): GroupProject | undefined => all.find(({ root }) => sameProjectKey(root, path));

  /** What Pomade is asked for, or a thrown sentence. `ask.isNew` is what the Owner's card said, once there is one. */
  const looked = (ask: EngineProjectAsk) => {
    const folder = named(ask.path);
    if (folder === "") throw new Error(PROBLEMS.root);
    if (HIDDEN.test(folder)) throw new Error(PROBLEMS.hiddenIn("folder's path"));
    if (/^~(\/|$)/.test(folder)) throw new Error(PROBLEMS.home(folder));
    const name = (ask.name ?? basename(folder)).trim();
    if (HIDDEN.test(name)) throw new Error(PROBLEMS.hiddenIn("name"));
    if (name.length > NAME_MAX) throw new Error(PROBLEMS.longName(NAME_MAX));
    const kind = (ask.isNew ?? !existsSync(join(workspace, folder))) ? "new" : "existing";
    const wantsGit = ask.git ?? kind === "new";
    const made = checkProjectCreateParams({ name, groupId, folder: { [kind]: folder, git: wantsGit } });
    if (!made.ok) {
      const { code, message } = made.error;
      throw new Error(code === "outside-workspace" ? PROBLEMS.outside(folder) : code === "capability-denied" ? PROBLEMS.pomades(folder) : code === "already-exists" ? PROBLEMS.root : message);
    }
    const { path } = made.value.folder;
    return { checked: made.value, kind, name, path, wantsGit } as const;
  };

  /** Resolves later; never once Crew stops, so that nothing is taken for a failure. */
  const later = (): Promise<void> =>
    new Promise((resolve) => {
      if (stopped) return;
      const timer = setTimeout(() => {
        waiting.delete(timer);
        resolve();
      }, retryMs).unref();
      waiting.add(timer);
    });

  /** Has Pomade make it, or finds that it did. Gives why its repository is not ready. */
  const make = async (ask: EngineProjectAsk): Promise<string | undefined> => {
    const { kind, name, path, wantsGit } = looked(ask);
    const params = { name, groupId, folder: kind === "new" ? { new: path, git: wantsGit } : { existing: path, git: wantsGit } };
    let looks = 0;
    let isUnsure = false;
    for (;;) {
      const pomade = host();
      const all = pomade && (await list().catch(() => undefined));
      if (pomade && all) {
        if (at(all.groups.find(({ id }) => id === groupId)?.projects ?? [], path)) return undefined;
        try {
          return (await pomade.project.create(params)).gitProblem;
        } catch (error) {
          say(`Pomade did not make the project in ${path}: ${error instanceof Error ? error.message : String(error)}`);
          if (error instanceof HostError && error.code !== "not-ready") {
            if (!isUnsure || error.code !== "already-exists" || ++looks >= LOOKS) throw new Error(pomadeRefused(error.code, error.message));
          } else isUnsure = true;
        }
      }
      await later();
    }
  };

  return {
    words: WORDS,
    async check(ask) {
      const { checked, kind, name, path, wantsGit } = looked(ask);
      const { groups, ungrouped } = await list();
      const taken = projectCreateRefusal(checked, { projects: [...groups.flatMap(({ projects }) => projects), ...ungrouped], hasGroup: () => true });
      if (taken) throw new Error(PROBLEMS.taken(taken.message));
      const problem = projectFolderProblem(workspace, kind, path);
      if (problem !== undefined) throw new Error(problem);
      const folder = join(workspace, path);
      const isNew = kind === "new";
      const own = !isNew && (await git.repoProblem(folder)) === undefined;
      const trackedBy = isNew || own ? undefined : await git.trackedBy(folder);
      if (wantsGit && trackedBy !== undefined) throw new Error(`${path} is part of the repository ${trackedBy}, so it gets none of its own. Leave git out.`);
      const settings = readSettings(folder);
      if (!settings.ok) throw new Error(settings.reason);
      return {
        path: folder,
        name,
        isNew,
        git: wantsGit && !own,
        hasGit: own || wantsGit,
        proposed: settings.settings,
        facts: { folder: `${path}${isNew ? ", a new folder" : ""}`, git: gitWords({ kind, name, path, git: wantsGit }, { own, trackedBy }) },
      };
    },
    async create(ask) {
      const path = named(ask.path);
      const folder = join(workspace, path);
      engine.expect(folder, ask);
      const problem = await make(ask);
      const inStep = (): Promise<void> => follow().catch((error: unknown) => say(`the engine's projects were not brought in step: ${String(error)}`));
      for (await inStep(); !engine.has(folder); await inStep()) await later();
      return problem === undefined ? undefined : `Its git repository is not ready: ${problem}`;
    },
    pressed(press) {
      const kept = presses.find(({ arg }) => arg === press.arg) ?? press;
      if (!presses.includes(kept)) {
        presses.push(kept);
        save();
      }
      return () => {
        if (stopped) return;
        presses = presses.filter((each) => each !== kept);
        save();
      };
    },
    unfinished: () => [...presses],
    stop() {
      stopped = true;
      for (const timer of waiting) clearTimeout(timer);
    },
  };
}
