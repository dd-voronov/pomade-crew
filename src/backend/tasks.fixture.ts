// What the task tests share: a workspace in a temp folder with the kit's fake Pomade over it, the tasks
// folder with its index, and git as the tests set it.

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import type { RosterAgent } from "pomade-kit/protocol";
import { connect, type HostClient } from "pomade-kit/sdk";
import { onTestFinished } from "vitest";

import manifest from "../../app/manifest.json" with { type: "json" };
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { cardAgents } from "./cardAgents.ts";
import { cardFiles } from "./cardFiles.ts";
import { type CardIndex, openCardIndex } from "./cardIndex.ts";
import { type CrewmateCalls, crewmateCalls } from "./crewmateCalls.ts";
import { crewmateCards } from "./crewmateCards.ts";
import { crewmateTabs } from "./crewmateTabs.ts";
import { crewmateTurns, type CrewmateTurns } from "./crewmateTurns.ts";
import type { CardStore } from "./emitCard.ts";
import type { Git } from "./git.ts";
import { type KeptTexts, keptTexts } from "./keptTexts.ts";
import { crewmateStarts, type Starts } from "./startCrewmate.ts";
import { type TaskFiles, taskFiles, tasksFolderOf } from "./taskFiles.ts";
import { openTaskIndex, type TaskIndex } from "./taskIndex.ts";

export const CALLER = { tabId: "tab-1", projectId: "quizlab" };

export function tempFolder(): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "crew-tasks-")));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** Git with one branch, main; it notes what it was asked, and `fails` says why an operation does not work. */
export function testGit(workspace: string, told: (worktree: string) => void): { git: Git; asked: string[]; branches: string[]; fails: { worktree?: string; remove?: string; repo?: string } } {
  const asked: string[] = [];
  const branches = ["main"];
  const fails: { worktree?: string; remove?: string; repo?: string } = {};
  const git: Git = {
    repoProblem: () => Promise.resolve(fails.repo),
    branches: () => Promise.resolve([...branches]),
    worktree(repo, branch) {
      asked.push(`worktree ${branch}`);
      if (fails.worktree !== undefined) return Promise.resolve({ ok: false, reason: fails.worktree });
      const worktree = join(repo, ".pomade", branch.replace("/", "-"));
      mkdirSync(worktree, { recursive: true });
      branches.push(branch);
      told(worktree.slice(workspace.length + 1));
      return Promise.resolve({ ok: true, worktree });
    },
    remove(_repo, branch) {
      asked.push(`remove ${branch}`);
      if (fails.remove !== undefined) return Promise.resolve({ ok: false, reason: fails.remove });
      const at = branches.indexOf(branch);
      if (at >= 0) branches.splice(at, 1);
      return Promise.resolve({ ok: true });
    },
  };
  return { git, asked, branches, fails };
}

export type TaskWorld = ReturnType<typeof testGit> & {
  workspace: string;
  state: string;
  files: TaskFiles;
  index: TaskIndex;
  fake: FakeHost;
  host: HostClient;
};

export async function taskWorld(options: { roster?: RosterAgent[] } = {}): Promise<TaskWorld> {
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
    agentTabs: [{ ...CALLER, agentId: "claude", sessionId: "s-1", title: "First mate", cwd: join(workspace, "quizlab") }],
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

export type Crew = { starts: Starts; messages: KeptTexts; news: KeptTexts; turns: CrewmateTurns; crewmateCalls: CrewmateCalls; cards: CardStore & { index: CardIndex } };

/** What the backend makes of the tasks folder beside its API, put together as `main.ts` does. */
export function crewOf(world: TaskWorld, now: () => number): Crew {
  const { files, index, state, workspace, host } = world;
  const say = (): void => {};
  const agentTabs = (): HostClient["agentTabs"] => host.agentTabs;
  const tabs = crewmateTabs({ files, index, now });
  const kept = (folder: string, agentOf: (task: string) => ReturnType<typeof tabs.agentOf>): KeptTexts => {
    const texts = keptTexts({ folder: join(state, folder), what: "The text", agentOf, agentTabs, changed: () => {}, say, now });
    onTestFinished(() => texts.stop());
    return texts;
  };
  const messages = kept("messages", tabs.agentOf);
  const news = kept("news", tabs.starterOf);
  const shelf = cardFiles(join(workspace, "Apps/pomade-crew/cards"));
  mkdirSync(shelf.folder, { recursive: true });
  const cardIndex = openCardIndex(join(state, "cards.sqlite"), shelf);
  onTestFinished(() => cardIndex.close());
  const cards = { files: shelf, index: cardIndex, agents: cardAgents(state) };
  const own = crewmateCards(cards);
  const turns = crewmateTurns({ files, index, state, agentTabs, openCards: own.open, messages, news, say, now });
  onTestFinished(() => turns.stop());
  const starts = crewmateStarts({ ...world, host: () => host, say, now });
  return { starts, messages, news, turns, cards, crewmateCalls: crewmateCalls({ files, index, cards: own, turns, starts, now }) };
}
