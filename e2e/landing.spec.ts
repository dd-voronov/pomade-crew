// A crewmate's merge card end to end: the built backend and commands as processes, a real git repository, and the
// card in Crew's real tab, where the Owner presses.

import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type Locator, test as base } from "@playwright/test";
import type { SavedCard } from "pomade-kit/cards";

import { AGENT, CREWMATE_SESSION } from "./support/crew";
import { type CrewWindow, MERGE, withCrewWindow } from "./support/window";

type Task = { id: string; key: string; status: string; worktreeDir: string; branch: string; crewmate: { tabId: string } };
type Landing = { crew: CrewWindow; at: Mate };

type Mate = {
  tabId: string;
  worktree: string;
  branch: string;
  main: string;
  task(): Promise<Task>;
  history(): Promise<Record<string, unknown>[]>;
  /** A commit of the crewmate's, whose turn is over. */
  commit(file: string, text: string, message: string): Promise<string>;
  /** Shows the merge card as the crewmate does. */
  show(more?: string[]): Promise<string>;
  rest(state?: "idle" | "working"): void;
};

const has = (path: string): Promise<boolean> => access(path).then(
  () => true,
  () => false,
);

/** The task of a crewmate that has committed its work and ended its turn. */
async function mateIn(crew: CrewWindow): Promise<Mate> {
  await writeFile(join(crew.repo, "quiz.txt"), "a question\n");
  await crew.git("add", ".");
  await crew.git("commit", "-qm", "chore: one question");
  expect(await crew.crew(["start", "--title", "Rewrite the order form", "--goal", "Each field says what is wrong.", "--user-words", "It loses what I typed!"])).toMatchObject({ exitCode: 0 });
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
    async show(more = []) {
      const { stdout } = await crew.card(["emit", ...MERGE, ...more], { POMADE_TAB_ID: tabId });
      const id = /\((card-[a-z0-9-]+)\)/.exec(stdout)?.[1];
      if (!id) throw new Error(`no card: ${stdout}`);
      return id;
    },
    rest: (state = "idle") => crew.fake.updateAgentTab(tabId, { state }),
  };
}

const test = base.extend<Landing>({
  crew: async ({ page }, use) => withCrewWindow(page, use),
  at: async ({ crew }, use) => use(await mateIn(crew)),
});

const openCard = async (crew: CrewWindow): Promise<Locator> => {
  await crew.panel.getByRole("button", { name: /order form/ }).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  return crew.tab().getByRole("article", { name: /order form/ });
};
const button = (card: Locator, name: string): Locator => card.locator("footer").getByRole("button", { name, exact: true });
const buttonsOf = (saved: SavedCard): string[] => saved.card.actions.map(({ id }) => id);

/** Nothing of the landing is left: the work is one commit on main, and there is no branch, worktree or agent. */
async function expectLanded(crew: CrewWindow, at: Mate, subject: string): Promise<void> {
  await expect.poll(async () => (await at.task()).status).toBe("done");
  expect(await crew.git("log", "--format=%s", `${at.main}..main`)).toBe(subject);
  expect(await crew.git("for-each-ref", "--format=%(refname:short)", "refs/heads")).toBe("main");
  expect(await has(at.worktree)).toBe(false);
  expect(await crew.git("status", "--porcelain")).toBe("");
  expect(crew.fake.agentTabs.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
  expect((await at.history()).filter(({ kind }) => kind === "landed")).toHaveLength(1);
  await expect.poll(async () => (await readdir(join(crew.state, "landings"), { recursive: true })).filter((name) => name.endsWith(".json"))).toEqual([]);
}

test("Merge puts the work on main as one commit with the crewmate's message, and leaves no branch, worktree or agent", async ({ crew, at }) => {
  await at.commit("form.txt", "words beside the field\n", "wip");
  await at.commit("form.txt", "words beside each field\n", "wip 2");
  const id = await at.show(["--squash-subject", "Say what is wrong beside each field", "--squash-body", "Closes the order form task."]);
  at.rest();
  const card = await openCard(crew);
  await button(card, "Merge the branch").click();
  await expect(crew.tab().getByText("Merged into main as")).toBeVisible();
  await expectLanded(crew, at, "Say what is wrong beside each field");
  expect(await crew.git("log", "-1", "--format=%b", "main")).toContain("Closes the order form task.");
  expect(await crew.git("show", "main:form.txt")).toBe("words beside each field");
  expect((await crew.saved(id)).state).toBe("answered");
  expect(crew.fake.sentAgentTexts).toEqual([]);
});

test("a commit after the card is not merged: the card says it is behind, and Merge is back once it is shown again", async ({ crew, at }) => {
  await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
  const id = await at.show();
  const card = await openCard(crew);
  await expect(button(card, "Merge the branch")).toBeEnabled();
  await at.commit("form.txt", "words beside each field\n", "Say it for each field");
  await button(card, "Merge the branch").click();
  await expect(card.getByRole("alert")).toContainText("Your answer was not taken.");
  await expect(card.locator("footer").getByRole("button")).toHaveText(["Discard"]);
  await expect(card.locator("header")).toContainText("Merge");
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
  expect((await crew.saved(id)).state).toBe("open");
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([at.tabId]);
  expect(crew.fake.sentAgentTexts[0]?.text).toContain(id);

  await at.show();
  at.rest();
  await button(card, "Merge the branch").click();
  await expectLanded(crew, at, "Merge the order form rewrite");
});

test("changes in no commit hold the Merge when the crewmate's turn ends, and it is back when they are gone", async ({ crew, at }) => {
  await at.commit("form.txt", "words\n", "Say what is wrong");
  const id = await at.show();
  await writeFile(join(at.worktree, "form.txt"), "half a thought\n");
  at.rest();
  await expect.poll(async () => buttonsOf(await crew.saved(id))).toEqual(["discard"]);
  at.rest("working");
  await crew.git("-C", at.worktree, "checkout", "--", ".");
  at.rest();
  await expect.poll(async () => buttonsOf(await crew.saved(id))).toEqual(["discard", "merge"]);
});

test("a conflict leaves main as it was, opens the card again and brings the crewmate back with the reason", async ({ crew, at }) => {
  await at.commit("quiz.txt", "a harder question\n", "Ask a harder one");
  const id = await at.show();
  at.rest();
  await writeFile(join(crew.repo, "quiz.txt"), "an easier question\n");
  await crew.git("commit", "-qam", "chore: ask an easier one");
  const main = await crew.git("rev-parse", "main");
  const card = await openCard(crew);
  await button(card, "Merge the branch").click();
  await expect.poll(async () => (await crew.saved(id)).revision).toBe(2);
  expect(await crew.saved(id)).toMatchObject({ state: "open" });
  expect(await crew.git("rev-parse", "main")).toBe(main);
  expect(await crew.git("status", "--porcelain")).toBe("");
  expect(await readFile(join(crew.repo, "quiz.txt"), "utf8")).toBe("an easier question\n");
  expect(await crew.git("rev-parse", "--verify", at.branch)).not.toBe("");
  await expect(card.getByText("The branch and main changed the same lines of quiz.txt.")).toBeVisible();

  await expect.poll(() => crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId).toBeDefined();
  const back = crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId ?? "";
  expect(back).not.toBe(at.tabId);
  crew.fake.updateAgentTab(back, { state: "idle" });
  await expect.poll(() => crew.fake.sentAgentTexts.find(({ tabId }) => tabId === back)?.text).toContain("quiz.txt");
  expect((await at.task()).crewmate.tabId).toBe(back);
});

test("a press waits while the crewmate works and while an agent works in the project's folder, and the card says for what", async ({ crew, at }) => {
  // eslint-disable-next-line playwright/no-skipped-test -- Pomade's own `pomade-git` learns of agents from a running Pomade, which no spec has
  test.skip(process.env.CREW_E2E_POMADE_GIT !== undefined, "the stand-in alone takes a file for an agent at work");
  await at.commit("form.txt", "words\n", "Say what is wrong");
  await at.show();
  await crew.agentInProject(true);
  const card = await openCard(crew);
  await button(card, "Merge the branch").click();
  await expect(card.getByText("Not merged yet. The crewmate is still working. This goes on when its turn ends.")).toBeVisible();
  expect(crew.fake.closedAgentTabs).toEqual([]);
  at.rest();
  await expect(card.getByText("Not merged yet. An agent is at work in a folder Git would change.")).toBeVisible();
  expect(crew.fake.closedAgentTabs).toEqual([at.tabId]);
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
  await crew.agentInProject(false);
  // Any change of a tab is a reason to look again.
  crew.fake.updateAgentTab(AGENT.tabId, { state: "working" });
  await expect(card.getByText(/^Merged into main as [0-9a-f]{7}$/)).toBeVisible();
  await expectLanded(crew, at, "Say what is wrong");
});

for (const op of ["merge", "remove"] as const) {
  test(`a backend killed right after git's ${op} finishes the landing at its next start, once`, async ({ crew, at }) => {
    await at.commit("form.txt", "words\n", "Say what is wrong");
    await at.show();
    at.rest();
    const card = await openCard(crew);
    await Promise.all([crew.killBackendAt(op), button(card, "Merge the branch").click()]);
    expect((await at.task()).status).toBe("active");
    await crew.startBackend();
    await expectLanded(crew, at, "Say what is wrong");
  });
}

test("Discard asks once more, then drops the branch and its worktree and tells the agent that started the task", async ({ crew, at }) => {
  await at.commit("form.txt", "words\n", "Say what is wrong");
  await at.show();
  at.rest();
  const card = await openCard(crew);
  await button(card, "Discard").click();
  await expect(card.getByRole("alert")).toHaveText("Discard deletes the branch and its worktree, with every commit that is not on main. Press Discard again to do it.");
  expect((await at.task()).status).toBe("active");
  await button(card, "Discard").click();
  await expect(card.getByText("Discarded the branch and its worktree")).toBeVisible();
  expect((await at.task()).status).toBe("dropped");
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
  expect(await crew.git("for-each-ref", "--format=%(refname:short)", "refs/heads")).toBe("main");
  expect(await has(at.worktree)).toBe(false);
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
});

test("the crewmate writes under its card and takes it back; stop ends it when it is idle", async ({ crew, at }) => {
  await at.commit("form.txt", "words\n", "Say what is wrong");
  const id = await at.show();
  const own = { POMADE_TAB_ID: at.tabId };
  expect(await crew.card(["reply", "--card-id", "merge", "--text", "The tests ran again."], own)).toMatchObject({ exitCode: 0 });
  expect(await crew.card(["reply", "--card-id", id, "--text", "Mine too."])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("a card is its author's alone") });
  await expect((await openCard(crew)).getByText("The tests ran again.")).toBeVisible();
  expect(await crew.card(["close", "--card-id", "merge", "--reason", "It needs another look."], own)).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("Closed card") });
  expect(await crew.saved(id)).toMatchObject({ state: "withdrawn", withdrawn: { reason: "It needs another look." } });
  expect(await crew.card(["revise-action", "--help"], own)).toMatchObject({ exitCode: 0 });

  const { key } = await at.task();
  expect(await crew.crew(["stop", key])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Wait until the turn ends") });
  at.rest();
  expect(await crew.crew(["stop", key])).toMatchObject({ exitCode: 0, stdout: expect.stringContaining(`Stopped the crewmate of ${key}`) });
  expect(crew.fake.closedAgentTabs).toEqual([at.tabId]);
  expect((await at.task()).status).toBe("active");
  expect(await has(at.worktree)).toBe(true);
});
