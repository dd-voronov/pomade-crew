// The leader of a group in a running Crew, with a stand-in for its agent: what a spec runs in its terminal is what an
// agent would.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type FrameLocator } from "@playwright/test";

import { aMoment } from "./pace";
import { AS_CREW, CREWMATE_SESSION, type CrewWorld, GROUP_LEADER_SESSION, type Finished } from "./crew";
import { screenPlace } from "./screenPlace";
import type { CrewWindow } from "./window";

export const GROUP = { id: "g-study", name: "Study" };

/** What a command that is to work prints. */
export async function does(ran: Promise<Finished>): Promise<string> {
  const done = await ran;
  expect(done, done.stdout).toMatchObject({ exitCode: 0 });
  return done.stdout;
}

/**
 * The tab of the group's leader, another one than `before`, once Crew has it on record. Pomade has the tab a moment
 * earlier, and what its agent does then is no Group Leader's yet; a real one's turn takes longer.
 */
export async function mateTabOf(crew: CrewWorld, groupId: string, before?: string): Promise<string> {
  let tabId: string | undefined;
  await expect.poll(async () => {
    ({ tabId } = (await crew.fake.callApi("mates.read", { groupId }, AS_CREW)) as { tabId?: string });
    return tabId !== undefined && tabId !== before;
  }, { timeout: 15_000 }).toBe(true);
  return tabId ?? "";
}

export type GroupLeader = {
  screen: FrameLocator;
  tabId: string;
  /** Its terminal, which is in no project. */
  env: Record<string, string>;
  /** The Owner writes to it on its screen: the message's id as a call cites it. */
  hears(text: string): Promise<string>;
  /** What was typed into its terminal since it started. */
  texts(): string[];
};

/** The Group Leader, started by the Owner's first message and at rest. */
export async function groupLeaderIn(crew: CrewWindow): Promise<GroupLeader> {
  const screen = await (await screenPlace(crew.page, crew.fake)).open(GROUP.id);
  const say = async (text: string): Promise<void> => {
    await screen.getByRole("textbox", { name: "Message the Group Leader" }).fill(text);
    await screen.getByRole("button", { name: "Send" }).click();
  };
  await say("Hello");
  const tabId = await mateTabOf(crew, GROUP.id);
  crew.fake.updateAgentTab(tabId, { sessionId: GROUP_LEADER_SESSION, state: "working" }, "first");
  await expect(screen.getByText("Hello")).toBeVisible();
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  const texts = (): string[] => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text);
  return {
    screen,
    tabId,
    env: { POMADE_TAB_ID: tabId, POMADE_PROJECT_ID: "__workspace__" },
    texts,
    async hears(text) {
      await aMoment(crew.page);
      await say(text);
      const heard = (): string | undefined => texts().find((each) => each.endsWith(`\n\n${text}`));
      await expect.poll(heard, { timeout: 15_000 }).toBeDefined();
      return /\[captain\] (message:[0-9a-f]+)\n\n[^\n]*$/.exec(heard() ?? "")?.[1] ?? "";
    },
  };
}

export type Task = { id: string; key: string; status: string; branch: string; worktreeDir: string; crewmate: { tabId: string } };
export const taskIn = async (crew: CrewWorld, project: string): Promise<Task & { history: Record<string, unknown>[] }> => {
  const folder = join(crew.tasks, `project-${project}`);
  const [name = ""] = await readdir(folder);
  const history = (await readFile(join(folder, name, "history.jsonl"), "utf8")).trim().split("\n");
  return { ...(JSON.parse(await readFile(join(folder, name, "task.json"), "utf8")) as Task), history: history.map((line) => JSON.parse(line) as Record<string, unknown>) };
};

/** A crewmate of its that has committed `file` in QuizLab, in the middle of its turn. */
export async function crewmateWith(crew: CrewWorld, mate: GroupLeader, file: string): Promise<Task> {
  await does(crew.crew(["start", "--project", "quizlab", "--title", "Say how long a question stays", "--goal", "The guide says it."], mate.env));
  const task = await taskIn(crew, "quizlab");
  crew.fake.updateAgentTab(task.crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  await expect.poll(async () => (await taskIn(crew, "quizlab")).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });
  const worktree = join(crew.workspace, task.worktreeDir);
  await writeFile(join(worktree, file), "A question stays for 30 seconds.\n");
  await crew.git("-C", worktree, "add", ".");
  await crew.git("-C", worktree, "commit", "-qm", "docs: say how long a question stays");
  return task;
}
