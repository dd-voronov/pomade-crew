// What the task tests share: a workspace in a temp folder with the kit's fake Pomade over it, the tasks
// folder with its index, and git as the tests set it.

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createFakeHost, type FakeHost, type FakeHostOptions } from "pomade-kit/fake-host";
import { connect, type HostClient } from "pomade-kit/sdk";
import { onTestFinished } from "vitest";

import manifest from "../../app/manifest.json" with { type: "json" };
import type { CardsChanged } from "../cards/api.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { cardAgents } from "./cardAgents.ts";
import { cardFiles } from "./cardFiles.ts";
import { cardReviews } from "./cardReviews.ts";
import { type CardIndex, openCardIndex } from "./cardIndex.ts";
import { type CrewParts, crewParts, type CrewPartsOptions } from "./crewParts.ts";
import type { CardStore } from "./emitCard.ts";
import type { Git, NotDone } from "./git.ts";
import { type TaskFiles, taskFiles, tasksFolderOf } from "./taskFiles.ts";
import { openTaskIndex, type TaskIndex } from "./taskIndex.ts";

export const CALLER = { tabId: "tab-1", projectId: "quizlab" };

export function tempFolder(): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "crew-tasks-")));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export type TestGit = {
  git: Git;
  asked: string[];
  branches: string[];
  /** The branch is at another commit, as after the crewmate's; its worktree has files that are not committed. */
  commit(branch: string, tip: string, message?: string, parent?: string): void;
  dirty: Map<string, number>;
  /** What is on main beside its start: one entry per landing. */
  landed: { branch: string; tip: string; message: string; commit: string }[];
  fails: { worktree?: string; remove?: NotDone; repo?: string; merge?: NotDone };
};

/** Git with one branch, main; it notes what it was asked to do, and `fails` says why an operation does not work. */
export function testGit(workspace: string, told: (worktree: string) => void): TestGit {
  const asked: string[] = [];
  const branches = ["main"];
  const tips = new Map<string, string>();
  const messages = new Map<string, string[]>();
  const parents = new Map<string, string>();
  const dirty = new Map<string, number>();
  const landed: TestGit["landed"] = [];
  const fails: TestGit["fails"] = {};
  const drop = (branch: string): void => {
    const at = branches.indexOf(branch);
    if (at >= 0) branches.splice(at, 1);
    tips.delete(branch);
    messages.delete(branch);
  };
  const git: Git = {
    repoProblem: () => Promise.resolve(fails.repo),
    trackedBy: () => Promise.resolve(undefined),
    branches: () => Promise.resolve([...branches]),
    worktree(repo, branch) {
      asked.push(`worktree ${branch}`);
      if (fails.worktree !== undefined) return Promise.resolve({ ok: false, reason: fails.worktree });
      const worktree = join(repo, ".pomade", branch.replace("/", "-"));
      mkdirSync(worktree, { recursive: true });
      branches.push(branch);
      tips.set(branch, "0000000");
      told(worktree.slice(workspace.length + 1));
      return Promise.resolve({ ok: true, worktree });
    },
    remove(_repo, branch) {
      asked.push(`remove ${branch}`);
      if (fails.remove !== undefined) return Promise.resolve(fails.remove);
      drop(branch);
      return Promise.resolve({ ok: true });
    },
    main: () => Promise.resolve("refs/heads/main"),
    version: (_repo, branch) => Promise.resolve(tips.get(branch)),
    uncommitted: (folder) => Promise.resolve(dirty.get(folder) ?? 0),
    files: () => Promise.resolve([]),
    ahead: (_repo, branch) => Promise.resolve(landed.some(({ tip }) => tip === tips.get(branch)) ? 0 : (messages.get(branch)?.length ?? 0)),
    messages: (_repo, branch) => Promise.resolve([...(messages.get(branch) ?? [])]),
    isOnMain: (_repo, commit) => Promise.resolve(landed.some((each) => each.commit === commit) ? true : [...tips.values()].includes(commit) ? false : undefined),
    parents: (_repo, commit) => Promise.resolve([parents.get(commit)].filter((parent) => parent !== undefined)),
    merge(_repo, branch, message) {
      asked.push(`merge ${branch}`);
      if (fails.merge !== undefined) return Promise.resolve(fails.merge);
      const tip = tips.get(branch);
      if (tip === undefined) return Promise.resolve({ ok: false, why: "refused", reason: `no branch ${branch}`, files: [] });
      const before = landed.find((each) => each.branch === branch && each.tip === tip);
      if (before) return Promise.resolve({ ok: true, commit: before.commit });
      const commit = `a${String(landed.length + 1).padStart(39, "0")}`;
      landed.push({ branch, tip, message, commit });
      return Promise.resolve({ ok: true, commit });
    },
    discard(_repo, branch, tip) {
      asked.push(`discard ${branch}`);
      const now = tips.get(branch);
      if (now !== undefined && now !== tip) return Promise.resolve({ ok: false, reason: `The branch ${branch} is at ${now}, not at ${tip}.` });
      drop(branch);
      return Promise.resolve({ ok: true });
    },
  };
  const commit: TestGit["commit"] = (branch, tip, message = "Add the quiz timer", parent = tips.get(branch)) => {
    if (parent !== undefined) parents.set(tip, parent);
    tips.set(branch, tip);
    messages.set(branch, [...(messages.get(branch) ?? []), message]);
  };
  return { git, asked, branches, commit, dirty, landed, fails };
}

export type TaskWorld = ReturnType<typeof testGit> & {
  workspace: string;
  state: string;
  files: TaskFiles;
  index: TaskIndex;
  fake: FakeHost;
  host: HostClient;
};

export async function taskWorld(options: Pick<FakeHostOptions, "roster" | "sessions" | "apps" | "state" | "projects" | "groups"> = {}): Promise<TaskWorld> {
  const root = tempFolder();
  const workspace = join(root, "ws");
  const state = join(root, "state");
  for (const folder of [join(workspace, "quizlab"), join(workspace, "bakery"), state]) mkdirSync(folder, { recursive: true });
  const files = taskFiles(tasksFolderOf(workspace));
  mkdirSync(files.folder, { recursive: true });
  const index = openTaskIndex(join(state, "tasks.sqlite"), files);
  onTestFinished(() => index.close());
  const fake = createFakeHost({
    manifest,
    workspaceRoot: workspace,
    projects: [
      { id: "quizlab", name: "QuizLab", root: "quizlab" },
      { id: "bakery", name: "Bakery", root: "bakery" },
    ],
    files: { "quizlab/notes.md": "", "bakery/notes.md": "" },
    agentTabs: [{ ...CALLER, agentId: "claude", sessionId: "s-1", title: "Group Leader", cwd: join(workspace, "quizlab") }],
    ...options,
  });
  const connected = await connect({ transport: fake.transport });
  if (connected.status !== "connected") throw new Error(connected.status);
  onTestFinished(() => connected.host.close());
  return { ...testGit(workspace, (worktree) => fake.writeFile(`${worktree}/.git`, "")), workspace, state, files, index, fake, host: connected.host };
}

/** Puts a record there as a start does. */
export function putTask({ files, index }: Pick<TaskWorld, "files" | "index">, task: TaskRecord): string {
  files.put(task);
  index.followAll();
  return taskFolderOf(task);
}

export type Crew = CrewParts & { cards: CardStore & { index: CardIndex }; told: CardsChanged[]; say: string[] };

/** What the backend makes of the tasks folder beside its API, with a cards folder of its own. */
export function crewOf(world: TaskWorld, now: () => number, over: Partial<CrewPartsOptions> = {}): Crew {
  const { files, index, state, workspace, git, host } = world;
  const shelf = cardFiles(join(workspace, "Apps/pomade-crew/cards"));
  mkdirSync(shelf.folder, { recursive: true });
  const cardIndex = openCardIndex(join(state, "cards.sqlite"), shelf);
  onTestFinished(() => cardIndex.close());
  const cards = { files: shelf, index: cardIndex, agents: cardAgents(state), reviews: cardReviews({ files: shelf, state }) };
  const told: CardsChanged[] = [];
  const say: string[] = [];
  const parts = crewParts({ files, index, store: cards, state, workspace, git, host: () => host, changed: (change) => told.push(change), closed: () => {}, say: (words) => say.push(words), now, ...over });
  onTestFinished(() => parts.stop());
  return { ...parts, cards, told, say };
}
