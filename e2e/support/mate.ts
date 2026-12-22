// A crewmate in a running Crew, as the specs of its cards have one: its task, its commits and its merge card.

import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type Locator } from "@playwright/test";

import { AGENT, CREWMATE_SESSION, type CrewWorld } from "./crew";
import { type CrewWindow, MERGE } from "./window";

export type Task = { id: string; key: string; status: string; worktreeDir: string; branch: string; crewmate: { tabId: string } };
export type Mate = {
  tabId: string;
  worktree: string;
  branch: string;
  main: string;
  task(): Promise<Task>;
  history(): Promise<Record<string, unknown>[]>;
  /** A commit of the crewmate's, whose turn is over. */
  commit(file: string, text: string, message: string): Promise<string>;
  /** The merge card it shows, as `emit` takes it. */
  card: string[];
  /** Shows the merge card as the crewmate does. */
  show(more?: string[]): Promise<string>;
  rest(state?: "idle" | "working"): void;
};

const PLAN = Array.from({ length: 24 }, (_, at) => `${at + 1}. Ask supplier ${at * 3} for a price.\n`).join("");

export const has = (path: string): Promise<boolean> => access(path).then(
  () => true,
  () => false,
);

/** A crewmate that has just been started, on its first turn. The project's main has a new commit, which goes to `remotes` before the start. */
export async function mateIn(crew: CrewWorld, { flags = [], remotes = [] }: { flags?: string[]; remotes?: string[] } = {}): Promise<Mate> {
  await writeFile(join(crew.repo, "quiz.txt"), "a question\n");
  await crew.git("add", ".");
  await crew.git("commit", "-qm", "chore: one question");
  for (const remote of remotes) await crew.git("push", "-q", remote, "main");
  expect(await crew.crew(["start", "--title", "Rewrite the order form", "--goal", "Each field says what is wrong.", "--user-words", "It loses what I typed!", ...flags])).toMatchObject({ exitCode: 0 });
  const owner = join(crew.tasks, `project-${AGENT.projectId}`);
  const [name = ""] = await readdir(owner);
  const task = async (): Promise<Task> => JSON.parse(await readFile(join(owner, name, "task.json"), "utf8")) as Task;
  const { worktreeDir, branch, crewmate } = await task();
  const { tabId } = crewmate;
  const worktree = join(crew.workspace, worktreeDir);
  crew.fake.updateAgentTab(tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  await expect.poll(async () => (await task()).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });
  return {
    tabId,
    worktree,
    branch,
    main: await crew.git("rev-parse", "main"),
    task,
    history: async () => (await readFile(join(owner, name, "history.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>),
    async commit(file, text, message) {
      await writeFile(join(worktree, file), text);
      await crew.git("-C", worktree, "add", ".");
      await crew.git("-C", worktree, "commit", "-qm", message);
      return crew.git("rev-parse", branch);
    },
    card: MERGE,
    async show(more = []) {
      const { stdout } = await crew.card(["emit", ...MERGE, ...more], { POMADE_TAB_ID: (await task()).crewmate.tabId });
      const id = /\((card-[a-z0-9-]+)\)/.exec(stdout)?.[1];
      if (!id) throw new Error(`no card: ${stdout}`);
      return id;
    },
    rest: (state = "idle") => crew.fake.updateAgentTab(tabId, { state }),
  };
}

/** The crewmate's branch has a page of its own and two copies of private files, one under another name with a line changed. */
export async function withCopies(crew: CrewWindow, at: Mate): Promise<{ id: string; receipt: string; edited: string }> {
  const edited = PLAN.replace("5. Ask supplier 12 for a price.", "5. Ask nobody.");
  const files = { [join(crew.repo, "private/suppliers.md")]: PLAN, [join(crew.workspace, "Knowledge/flour.md")]: PLAN.replaceAll("supplier", "miller"), [join(at.worktree, "docs/plan.md")]: edited, [join(at.worktree, "docs/flour.md")]: PLAN.replaceAll("supplier", "miller") };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
  const { stdout } = await crew.card(["emit", ...MERGE], { POMADE_TAB_ID: at.tabId });
  return { id: /\((card-[a-z0-9-]+)\)/.exec(stdout)?.[1] ?? "", receipt: stdout, edited };
}

export const openCard = async (crew: CrewWindow): Promise<Locator> => {
  await crew.panel.getByRole("button", { name: /order form/ }).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  return crew.tab().getByRole("article", { name: /order form/ });
};
export const button = (card: Locator, name: string): Locator => card.locator("footer").getByRole("button", { name, exact: true });
