// A crewmate's merge card end to end: the built backend and commands as processes, a real git repository, and the
// card in Crew's real tab, where the Owner presses.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";
import type { SavedCard } from "pomade-kit/cards";

import { AGENT, CREWMATE_SESSION } from "./support/crew";
import { button, has, type Mate, mateIn, openCard, withCopies } from "./support/mate";
import { aMoment, LANDS } from "./support/pace";
import { type CrewWindow, withCrewWindow } from "./support/window";

/** A test that waits for one look more while the computer is busy. */
base.describe.configure({ timeout: 60_000 });

type Landing = { crew: CrewWindow; at: Mate };

const test = base.extend<Landing>({
  crew: async ({ page }, use) => withCrewWindow(page, use),
  at: async ({ crew }, use) => use(await mateIn(crew)),
});

const buttonsOf = (saved: SavedCard): string[] => saved.card.actions.map(({ id }) => id);

/** Nothing of the landing is left: the work is one commit on main, and there is no branch, worktree or agent. */
async function expectLanded(crew: CrewWindow, at: Mate, subject: string): Promise<void> {
  await expect.poll(async () => (await at.task()).status, LANDS).toBe("done");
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
  await expect(crew.tab().getByText("Merged into main as")).toBeVisible(LANDS);
  await expectLanded(crew, at, "Say what is wrong beside each field");
  expect(await crew.git("log", "-1", "--format=%b", "main")).toContain("Closes the order form task.");
  expect(await crew.git("show", "main:form.txt")).toBe("words beside each field");
  expect((await crew.saved(id)).state).toBe("answered");
  expect(crew.fake.sentAgentTexts).toEqual([]);
});

test("what the Owner writes with Merge reaches the agent that started the crewmate, once the work is on main", async ({ crew, at }) => {
  await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
  const id = await at.show();
  at.rest();
  const card = await openCard(crew);
  await card.getByLabel("Anything to add?").fill("Show it to the bakers first.");
  await button(card, "Merge the branch").click();
  await expectLanded(crew, at, "Say what is wrong");
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
  const text = crew.fake.sentAgentTexts[0]?.text ?? "";
  expect(text).toContain(`The captain pressed Merge on the crewmate's card ${id}.`);
  expect(text).toContain(`The commit is ${(await crew.git("rev-parse", "main")).slice(0, 7)}.`);
  expect(text).toMatch(/The captain said with it: Show it to the bakers first\.$/);
});

test("what the Owner picks in the card's body reaches that agent with Merge alone", async ({ crew, at }) => {
  await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
  const question = '<fieldset data-inf-options-only><legend>Who sees it first?</legend><label><input type="radio" name="first" value="bakers" data-inf-recommended required> The bakers</label><label><input type="radio" name="first" value="all" required> Everyone</label></fieldset>';
  const id = await at.show();
  await crew.rewrite(id, (saved) => ({ ...saved, card: { ...saved.card, body: `${saved.card.body}${question}` } }));
  at.rest();
  const card = await openCard(crew);
  await crew.tab().frameLocator("iframe").getByRole("radio", { name: "The bakers" }).check();
  await button(card, "Merge the branch").click();
  await expectLanded(crew, at, "Say what is wrong");
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
  expect(crew.fake.sentAgentTexts[0]?.text).toMatch(/The captain said with it: Their answers to the card's questions:\n- first: "The bakers" \(bakers\), as proposed$/);
});

test("a commit after the card is not merged: the card says it is behind, and Merge is back once it is shown again", async ({ crew, at }) => {
  await at.commit("form.txt", "words beside the field\n", "Say what is wrong");
  const id = await at.show();
  const card = await openCard(crew);
  await expect(button(card, "Merge the branch")).toBeEnabled();
  await at.commit("form.txt", "words beside each field\n", "Say it for each field");
  await button(card, "Merge the branch").click();
  await expect(card.getByRole("alert")).toContainText("Your answer was not taken.");
  await expect(card.locator("footer").getByRole("button")).toHaveText(["Discard⌘1", "Chat"]);
  await expect(card.locator("header")).toContainText("Merge");
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
  expect((await crew.saved(id)).state).toBe("open");
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([at.tabId]);
  expect(crew.fake.sentAgentTexts[0]?.text).toContain(id);

  await at.show();
  at.rest();
  await aMoment(crew.page);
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
  await expect(card.getByText(/^Merged into main as [0-9a-f]{7}$/)).toBeVisible(LANDS);
  await expectLanded(crew, at, "Say what is wrong");
});

for (const op of ["merge", "remove"] as const) {
  test(`a backend killed right after git's ${op} finishes the landing at its next start, once`, async ({ crew, at }) => {
    await at.commit("form.txt", "words\n", "Say what is wrong");
    await at.show();
    at.rest();
    const card = await openCard(crew);
    await card.getByLabel("Anything to add?").fill("Show it to the bakers first.");
    await Promise.all([crew.killBackendAt(op), button(card, "Merge the branch").click()]);
    expect((await at.task()).status).toBe("active");
    await crew.startBackend();
    await expectLanded(crew, at, "Say what is wrong");
    await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId, text }) => [tabId, text.includes("Show it to the bakers first.")])).toEqual([[AGENT.tabId, true]]);
  });
}

test("copies of private files do not land: the card names them, and the crewmate is told", async ({ crew, at }) => {
  const { receipt } = await withCopies(crew, at);
  expect(receipt).toContain(`- docs/plan.md, a copy of ${join(crew.repo, "private/suppliers.md")}`);
  expect(receipt).toContain(`- docs/flour.md, a copy of ${join(crew.workspace, "Knowledge/flour.md")}`);
  expect(receipt).toContain("Do not commit them again");
  expect(receipt).not.toMatch(/put.*back/i);
  at.rest();
  const card = await openCard(crew);
  const section = card.getByRole("region", { name: "Left out" });
  await expect(section.getByRole("status")).toHaveText("2 private files will not land");
  await expect(section.getByRole("listitem")).toHaveCount(0);
  const show = section.getByRole("button", { name: "Show the files left out" });
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await show.focus();
  await crew.page.keyboard.press("Enter");
  await expect(section.getByRole("listitem")).toHaveText([/docs\/flour\.md\s*Same as Knowledge\/flour\.md/, /docs\/plan\.md\s*Nearly the same as private\/suppliers\.md/]);
  await button(card, "Merge the branch").click();
  await expect(section.getByRole("status")).toHaveText("2 private files did not land", LANDS);
  await expect(section.getByRole("button", { name: /Put back/ })).toHaveCount(0);
  await expectLanded(crew, at, "Say what is wrong");
  expect(await crew.git("ls-tree", "-r", "--name-only", "main")).toBe(".gitignore\nform.txt\nquiz.txt");
});

test("a file the Owner puts back lands with the merge, and the choice is free to take back before it", async ({ crew, at }) => {
  const { edited } = await withCopies(crew, at);
  at.rest();
  const card = await openCard(crew);
  const section = card.getByRole("region", { name: "Left out" });
  await section.getByRole("button", { name: "Show the files left out" }).click();
  await section.getByRole("button", { name: "Put back docs/plan.md" }).press("Space");
  await section.getByRole("button", { name: "Put back docs/flour.md" }).click();
  await expect(section.getByRole("status")).toHaveText("2 will land");
  await aMoment(crew.page);
  await section.getByRole("button", { name: "Leave out docs/flour.md" }).click();
  await expect(section.getByRole("status")).toHaveText("1 private file will not land · 1 will land");
  expect(await crew.git("log", "--format=%s", `main..${at.branch}`)).toBe("Leave out copies of private files\nSay what is wrong");
  await button(card, "Merge the branch").click();
  await expect(section.getByRole("status")).toHaveText("1 private file did not land · 1 landed on your word", LANDS);
  await expectLanded(crew, at, "Say what is wrong");
  expect(await crew.git("show", "main:docs/plan.md")).toBe(edited.trimEnd());
  expect(await crew.git("ls-tree", "-r", "--name-only", "main", "docs/")).toBe("docs/plan.md");
});

for (const step of ["prepared", "ended"] as const) {
  test(`a backend killed between the press and the merge, its note at "${step}", puts a file back once`, async ({ crew, at }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- Pomade's own `pomade-git` learns of agents from a running Pomade, which no spec has
    test.skip(process.env.CREW_E2E_POMADE_GIT !== undefined, "the stand-in alone takes a file for an agent at work");
    const { edited } = await withCopies(crew, at);
    at.rest();
    // The merge waits for this agent, so the backend dies before it.
    await crew.agentInProject(true);
    const card = await openCard(crew);
    const section = card.getByRole("region", { name: "Left out" });
    await section.getByRole("button", { name: "Show the files left out" }).click();
    await section.getByRole("button", { name: "Put back docs/plan.md" }).click();
    await button(card, "Merge the branch").click();
    await expect(card.getByText("Not merged yet. An agent is at work in a folder Git would change.")).toBeVisible();
    await crew.killBackend();
    const commits = await crew.git("log", "--format=%H %s", `main..${at.branch}`);
    expect(commits.split("\n").map((line) => line.slice(41))).toEqual(["Put back files on the Owner's word", "Leave out copies of private files", "Say what is wrong"]);
    const folder = join(crew.state, "landings");
    const [note = ""] = (await readdir(folder, { recursive: true })).filter((name) => name.endsWith(".json"));
    const { added, ...landing } = JSON.parse(await readFile(join(folder, note), "utf8")) as { step: string; added: string };
    expect(landing.step).toBe("prepared");
    // At "ended" the commit is made and the note does not know it yet.
    await writeFile(join(folder, note), JSON.stringify(step === "ended" ? { ...landing, step } : { ...landing, added }));
    await crew.startBackend();
    await expect(card.getByText("Not merged yet. An agent is at work in a folder Git would change.")).toBeVisible();
    expect(await crew.git("log", "--format=%H %s", `main..${at.branch}`)).toBe(commits);
    await crew.agentInProject(false);
    crew.fake.updateAgentTab(AGENT.tabId, { state: "working" });
    await expectLanded(crew, at, "Say what is wrong");
    expect(await crew.git("show", "main:docs/plan.md")).toBe(edited.trimEnd());
    await expect(section.getByRole("status")).toHaveText("1 private file did not land · 1 landed on your word");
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
  await aMoment(crew.page);
  await button(card, "Discard").click();
  await expect(card.getByText("Discarded the branch and its worktree")).toBeVisible();
  expect((await at.task()).status).toBe("dropped");
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
  expect(await crew.git("for-each-ref", "--format=%(refname:short)", "refs/heads")).toBe("main");
  expect(await has(at.worktree)).toBe(false);
  await expect.poll(() => crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
});

test("the crewmate writes under its card and takes it back; stop ends it in the middle of its turn", async ({ crew, at }) => {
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
  expect(await crew.crew(["stop", key])).toMatchObject({ exitCode: 0, stdout: expect.stringContaining(`Stopped the crewmate of ${key}`) });
  expect([crew.fake.interruptedAgentTabs, crew.fake.closedAgentTabs]).toEqual([[at.tabId], [at.tabId]]);
  expect((await at.task()).status).toBe("active");
  expect(await has(at.worktree)).toBe(true);
});
