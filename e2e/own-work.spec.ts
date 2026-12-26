// How the work of the crew's own sessions lands, on the screen: the copies of private files that a merge leaves out, what
// the crew may do in a project, and work that was discarded and is kept.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type FrameLocator, type Locator, type Page, test, type TestInfo } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";
import { HostError } from "pomade-kit/sdk";

import { type FakeEngine, MERGE, SHIPPING } from "../src/backend/engine/engineCards.fixture";
import { popupOf } from "../src/ui/mate/popups";
import { keptRepos } from "./support/keptRepos";
import { GROUP, type OwnCrew, withOwnCrew } from "./support/ownCrew";
import { aMoment } from "./support/pace";
import { openOver } from "./support/popupLayer";
import { resize } from "./support/resize";

const OUT = [
  { path: "docs/plan.md", hash: "a1", original: "Projects/shop/private/plan.md", same: true, back: false, waits: false },
  { path: "docs/prices.md", hash: "b2", original: "Knowledge/prices.md", same: false, back: false, waits: false },
];
const withMerge = (engine: FakeEngine): void => {
  engine.open = [MERGE];
  engine.leftOut = OUT;
};
const asked = (engine: FakeEngine, name: string): unknown[][] => engine.asked.filter(([request]) => request === name);

for (const theme of ["light", "dark"] as const)
  test(`a file put back comes with the card's next version, and only that one merges, ${theme}`, async ({ page }, info) => {
    await withOwnCrew(
      page,
      async ({ fake, engine, panel, tab, news, page }) => {
        fake.setTheme(theme);
        await expect(panel.locator("html")).toHaveAttribute("data-theme", theme);
        await panel.getByText(String(MERGE.title)).click();
        const part = tab.getByRole("region", { name: "Left out" });
        const words = part.getByRole("status");
        await expect(words).toHaveText("2 private files will not land");
        await part.getByRole("button", { name: "Show the files left out" }).click();
        await expect(part.getByRole("listitem").nth(1)).toContainText("Nearly the same as Knowledge/prices.md");
        await part.getByRole("button", { name: "Put back docs/plan.md" }).click();
        await expect(words).toHaveText("1 private file will not land · 1 will be in the card’s next version");
        await expect(part.getByRole("listitem").nth(0)).toContainText("In the next version");
        expect(asked(engine, "inf:task:steer")).toEqual([["inf:task:steer", MERGE.taskId, expect.stringContaining("- docs/plan.md\n")]]);
        await page.screenshot({ path: info.outputPath("put-back.png") });

        const merge = tab.getByRole("button", { name: "Merge", exact: true });
        await expect(merge).toBeDisabled();
        await expect(merge).toHaveAttribute("title", /next version of this card/);
        await expect(tab.getByRole("button", { name: "Discard" })).toBeEnabled();

        engine.open = [{ ...MERGE, offerId: "9e8a7d16-b3c5-4f29-9a60-1c2d3e4f5a07" }];
        engine.leftOut = engine.leftOut.map((file) => ({ ...file, waits: false }));
        news();
        await expect(words).toHaveText("1 private file will not land · 1 will land");
        await expect(merge).toBeEnabled();
        await page.screenshot({ path: info.outputPath("next-version.png") });
        // A version that has just come takes no press for a moment.
        await expect(async () => {
          await part.getByRole("button", { name: "Leave out docs/plan.md" }).click({ timeout: 500 });
          await expect(part.getByRole("listitem").nth(0)).toContainText("Not in the next version", { timeout: 500 });
        }).toPass({ intervals: [800] });
        await expect(words).toHaveText("1 private file will not land · 1 will be out of the card’s next version");
        await expect(merge).toBeDisabled();
        await part.getByRole("button", { name: "Put back docs/plan.md" }).click();
        await expect(words).toHaveText("1 private file will not land · 1 will land");
        await merge.click();
        await expect.poll(() => asked(engine, "inf:cards:act").length).toBe(1);
      },
      withMerge,
    );
  });

test("a choice the crewmate could not be told of is kept, and says so", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ engine, panel, tab }) => {
      engine.answers["inf:task:steer"] = () => ({ ok: false, text: "It is closed." });
      await panel.getByText(String(MERGE.title)).click();
      const part = tab.getByRole("region", { name: "Left out" });
      await part.getByRole("button", { name: "Show the files left out" }).click();
      await part.getByRole("button", { name: "Put back docs/plan.md" }).click();
      await expect(tab.getByRole("alert")).toContainText("the crewmate could not be asked for a new version");
      await expect(part.getByRole("listitem").nth(0)).toContainText("In the next version");
    },
    withMerge,
  );
});

test("the part fits a narrow tab", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async ({ engine, panel, tab, page }) => {
      // The strip and the panel beside the tab take 284 px.
      await page.setViewportSize({ width: 284 + 374, height: 820 });
      engine.leftOut = OUT.map((file, at) => (at === 0 ? { ...file, back: true, waits: true } : file));
      await panel.getByText(String(MERGE.title)).click();
      const part = tab.getByRole("region", { name: "Left out" });
      await part.getByRole("button", { name: "Show the files left out" }).click();
      await expect(part.getByRole("listitem")).toHaveCount(2);
      await page.screenshot({ path: info.outputPath("narrow.png") });
      expect(await part.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
    },
    withMerge,
  );
});

test("a project set to read-only is locked by the time the choice is on the screen, and open again the same way", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ lock, screen: open, engine }) => {
      const root = lock.folders().find(({ path }) => path.endsWith("quizlab"))?.path ?? "";
      expect(root).not.toBe("");
      const screen = await open();
      await screen.getByRole("button", { name: "Group", exact: true }).click();
      const choice = screen.getByRole("region", { name: /^Group:/ }).getByRole("combobox", { name: "QuizLab" });
      // A folder without git is closed until it is opened.
      await expect(choice).toHaveValue("read-only");
      await choice.selectOption("open");
      // It takes a press again once the lock is what was chosen.
      await expect(choice).toBeEnabled();
      await expect(choice).toHaveValue("open");
      expect(lock.lockOf(join(root, "new.md"))).toBeUndefined();
      await choice.selectOption("read-only");
      await expect(choice).toBeEnabled();
      await expect(choice).toHaveValue("read-only");
      expect(lock.lockOf(join(root, "new.md"))).toBe(root);
      expect(engine.asked.filter(([request]) => request === "inf:task:steer")).toEqual([]);
    },
    (_engine, workspace) => void mkdir(join(workspace, "Projects/quizlab"), { recursive: true }),
  );
});

const DAY = 24 * 60 * 60_000;
const NARROW = 374;
/** On the screen a popup has this much less than the window. */
const AROUND = 48;
const WINDOW = { width: 1280, height: 880 };
const TITLE = "Shipping is counted once an order";
const DISCARDED = [
  { root: "Projects/shop", id: SHIPPING.id, key: "SHOP-9", title: TITLE, project: "r-shop", daysAgo: 2 },
  { root: "Projects/quizlab", id: "4b0d7e21", key: "QUIZ-4", title: "A sound for the last ten seconds", project: "r-quiz", daysAgo: 5 },
  { root: "Projects/shop", id: "c31f0a96", key: "SHOP-3", title: "A brand on each product", project: "r-shop", daysAgo: 22 },
];

/** Three git projects, a folder without git, which is read-only at first, and what the group's document says. */
async function fourProjects(engine: FakeEngine, workspace: string): Promise<ReturnType<typeof keptRepos>> {
  const repos = keptRepos(workspace);
  const { group } = engine.running;
  group.projects = [...group.projects, { id: "p-recipes", name: "Recipes", root: "Projects/recipes" }, { id: "p-notes", name: "Notes", root: "Projects/notes" }];
  for (const root of ["Projects/shop", "Projects/quizlab", "Projects/recipes"]) repos.make(root);
  await mkdir(join(workspace, "Projects/notes"), { recursive: true });
  const document = join(workspace, "Apps/pomade-crew/groups", GROUP);
  await mkdir(document, { recursive: true });
  await writeFile(join(document, "GROUP.md"), "# Side projects\n\nNora's shop, a quiz and her recipes. Prices are in euros.\n\n- Ask before a new package is added.\n- Notes is for reading: plans are written there by hand.\n");
  return repos;
}
/** The same with every project open for work, and three discarded tasks whose work is kept. */
async function threeDiscarded(engine: FakeEngine, workspace: string): Promise<void> {
  const repos = await fourProjects(engine, workspace);
  repos.make("Projects/notes");
  engine.tasks = Object.fromEntries(DISCARDED.map(({ id, key, title, project }) => [id, { key, title, project, closed: true, works: false }]));
  engine.board = DISCARDED.map(({ id, key, title }) => ({ ...SHIPPING, id, key, title, status: "dropped" as const, activity: null, closedAt: SHIPPING.updatedAt }));
  for (const { root, id, daysAgo } of DISCARDED) repos.keep(root, id, Date.now() - daysAgo * DAY);
}

const groupCard = async (screen: FrameLocator) => {
  await screen.getByRole("button", { name: "Group", exact: true }).click();
  return screen.getByRole("region", { name: /^Group:/ });
};
async function discardedTask({ fake, screen: open }: OwnCrew) {
  const screen = await open();
  openOver(fake, GROUP, { main: popupOf({ kind: "task", projectId: "p-shop", taskId: SHIPPING.id }) });
  const task = screen.getByRole("region", { name: "Task: SHOP-9" });
  await expect(task.getByRole("heading", { name: TITLE })).toBeVisible();
  return task;
}
/** A picture of a popup in a wide window, at 374 px, and in a window of 374 px, where nothing in it is cut off at its side. */
async function atEachWidth(page: Page, fake: FakeHost, popup: Locator, info: TestInfo, name: string): Promise<void> {
  await page.mouse.move(2, 2);
  for (const [width, as] of [[WINDOW.width, ""], [NARROW + AROUND, "-374"], [NARROW, "-window-374"]] as const) {
    await resize(page, fake, { ...WINDOW, width });
    const over = await popup.evaluate((box) => Math.max(...[...box.querySelectorAll("*")].map((each) => each.getBoundingClientRect().right)) - box.getBoundingClientRect().right);
    expect(over, `${name} in a window of ${width} px`).toBeLessThanOrEqual(0);
    await popup.screenshot({ path: info.outputPath(`${name}${as}.png`) });
  }
  await resize(page, fake, WINDOW);
}
const callsOf = ({ work }: OwnCrew, method: string): unknown[] => work.asked.filter(([asked]) => asked === method).map(([, params]) => params);
/** Holds a method's answer back until it is refused. */
function heldBack({ work }: OwnCrew, method: string): { refuse: (error: Error) => void } {
  let refuse = (_error: Error): void => {};
  const answer = new Promise<never>((_, reject) => (refuse = reject));
  // It may be refused before the call has come.
  answer.catch(() => {});
  work.instead[method] = () => answer;
  return { refuse };
}
const GONE = () => Promise.reject(new HostError("not-found", "No engine runs for the group g-shop."));

test.describe("discarded work", () => {
  test.use({ deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });

  test("the task says that its work is kept, and brings it back on a branch once, whose name is copied", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { fake, workspace } = crew;
        const repos = keptRepos(workspace);
        const task = await discardedTask(crew);
        const kept = task.getByRole("group", { name: "Its discarded work" });
        await expect(kept).toContainText("Its work is kept.Nothing of it is on main. You can have it on a branch of its own. Group, at the top of this screen, lists it too.");
        await crew.screen().then((screen) => screen.getByRole("button", { name: "Waiting on you" }).click());
        await atEachWidth(page, fake, task, info, "task-kept");
        await aMoment(page);
        await kept.getByRole("button", { name: "Bring it back" }).dblclick();
        await expect(kept).toContainText("Its work is back on the branch crew-kept/SHOP-9 in Shop.The branch you are on and your files are as they were.");
        expect(callsOf(crew, "work.bringBack")).toEqual([{ groupId: GROUP, projectId: "p-shop", task: SHIPPING.id }]);
        expect(repos.branches("Projects/shop")).toEqual(["crew-kept/SHOP-9", "main"]);
        expect(repos.run("Projects/shop", ["branch", "--show-current"])).toBe("main");
        await atEachWidth(page, fake, task, info, "task-back");
        await aMoment(page);
        await kept.getByRole("button", { name: "Copy its name" }).click();
        await expect(kept.getByRole("button", { name: "Copied" })).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("crew-kept/SHOP-9");
        await expect(kept.getByRole("button", { name: "Copy its name" })).toBeVisible();

        // The Owner is done with the branch: the task says so the next time it is opened.
        repos.run("Projects/shop", ["branch", "-qD", "crew-kept/SHOP-9"]);
        crew.news("inf:event", { type: "task_event", taskId: SHIPPING.id, kind: "note" });
        await expect(kept).toContainText("Its work was brought back on the branch crew-kept/SHOP-9 in Shop.That branch is gone, or does not have the work any more. You can bring it back again.");
        await atEachWidth(page, fake, task, info, "task-branch-gone");
        await aMoment(page);
        await kept.getByRole("button", { name: "Bring it back" }).click();
        await expect(kept).toContainText("Its work is back on the branch crew-kept/SHOP-9 in Shop.");
      },
      threeDiscarded,
    );
  });

  test("while it is brought back the button takes no press, and each refusal is said beside it", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { work } = crew;
        const task = await discardedTask(crew);
        const kept = task.getByRole("group", { name: "Its discarded work" });
        const press = kept.getByRole("button", { name: "Bring it back" });
        const said = kept.getByRole("alert");
        const answer = heldBack(crew, "work.bringBack");
        await press.click();
        await expect(press).toBeDisabled();
        answer.refuse(new Error("git update-ref failed in /Users/me/shop: cannot lock ref"));
        await expect(said).toHaveText("Nothing was brought back. Something went wrong in Crew.");
        await expect(press).toBeEnabled();
        for (const [instead, words] of [
          [() => Promise.resolve({ status: "missing" }), "Nothing was brought back: this work is not kept in Shop any more."],
          [GONE, "Nothing was brought back: the crew of this group is not running, or Shop is not in the group any more."],
        ] as const) {
          work.instead["work.bringBack"] = instead;
          await aMoment(page);
          await press.click();
          await expect(said).toHaveText(words);
        }
        await task.screenshot({ path: info.outputPath("task-refused.png") });
        expect(callsOf(crew, "work.bringBack")).toHaveLength(3);
        delete work.instead["work.bringBack"];
        await aMoment(page);
        await press.click();
        await expect(kept).toContainText("Its work is back");
        await expect(said).toHaveCount(0);
      },
      threeDiscarded,
    );
  });

  test("an open task follows what is kept and what another screen brings back", async ({ page }) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { engine, work, news, workspace } = crew;
        const task = await discardedTask(crew);
        const kept = task.getByRole("group", { name: "Its discarded work" });
        await expect.poll(() => callsOf(crew, "work.kept").length).toBeGreaterThan(0);
        await expect(kept).toHaveCount(0);
        // The engine closes the task first, keeps its work, and then writes a line on the task.
        const { root, id } = DISCARDED[0] as (typeof DISCARDED)[number];
        keptRepos(workspace).keep(root, id, Date.now());
        news("inf:event", { type: "task_event", taskId: id, kind: "note" });
        await expect(kept).toContainText("Its work is kept.");
        await work.ask("work.bringBack", { groupId: GROUP, projectId: "p-shop", task: id });
        await expect(kept).toContainText("Its work is back on the branch crew-kept/SHOP-9");
        // One that is at work again, or landed, says nothing of it.
        engine.board = engine.board.map((each) => ({ ...each, status: "done" }));
        news("inf:tasks");
        await expect(task).toContainText("Done");
        await expect(kept).toHaveCount(0);
      },
      async (engine, workspace) => {
        await threeDiscarded(engine, workspace);
        keptRepos(workspace).run("Projects/shop", ["update-ref", "-d", `refs/infinitary/kept/${SHIPPING.id}`]);
      },
    );
  });

  const rowsOf = (card: Locator): Locator => card.getByRole("list", { name: "Discarded work that is kept" }).getByRole("listitem");
  const hiddenRefs = (workspace: string, root: string): string => keptRepos(workspace).run(root, ["for-each-ref", "--format=%(refname) %(objectname)", "refs/infinitary/"]);

  test("the group's card lists what waits, the newest first, and what is brought back leaves it for good", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { fake, work, workspace } = crew;
        const screen = await crew.screen();
        const card = await groupCard(screen);
        const rows = rowsOf(card);
        await expect(rows).toHaveCount(3);
        await expect(rows).toContainText([/^SHOP-9 · Shipping is counted once an orderShop · discarded \d+ \w{3}/, /^QUIZ-4 · A sound for the last ten secondsQuizLab · discarded \d/, /^SHOP-3 · A brand on each productShop · discarded \d/]);
        // With every project open for work there is no guard to take away.
        await expect(card.getByRole("checkbox")).toHaveCount(0);
        await expect(card).not.toContainText("under that guard");

        work.instead["work.bringBack"] = GONE;
        await rows.nth(1).getByRole("button", { name: /^Bring it back/ }).click();
        await expect(rows.nth(1).getByRole("alert")).toContainText("Nothing was brought back: the crew of this group is not running");
        await expect(card.getByRole("alert")).toHaveCount(1);
        await card.screenshot({ path: info.outputPath("group-refused.png") });
        delete work.instead["work.bringBack"];
        await aMoment(page);
        await rows.nth(0).getByRole("button", { name: /^Bring it back/ }).dblclick();
        const back = card.getByRole("status");
        await expect(back).toContainText("SHOP-9 is back on the branch crew-kept/SHOP-9 in Shop.");
        await expect(rows).toHaveCount(2);
        await expect(card.getByRole("alert")).toHaveCount(0);
        expect(callsOf(crew, "work.bringBack")).toHaveLength(2);
        await aMoment(page);
        await back.getByRole("button", { name: "Copy its name" }).click();
        await expect(back.getByRole("button", { name: "Copied" })).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("crew-kept/SHOP-9");
        await screen.getByRole("button", { name: "Waiting on you" }).click();
        await atEachWidth(page, fake, card, info, "group-kept");

        // Another screen brings one back: it leaves this list as well.
        await work.ask("work.bringBack", { groupId: GROUP, projectId: "p-quiz", task: "4b0d7e21" });
        await expect(rows).toHaveCount(1);
        // The last one has nothing to delete all of.
        await expect(card.getByRole("button", { name: "Delete all" })).toHaveCount(0);
        await aMoment(page);
        await rows.getByRole("button", { name: /^Bring it back/ }).click();
        await expect(back.getByRole("listitem")).toHaveCount(2);
        await expect(rows).toHaveCount(0);
        await card.screenshot({ path: info.outputPath("group-all-back.png") });

        // The words are gone with the popup, and so is the work from the list, whatever becomes of the branch.
        await card.getByRole("button", { name: "Close" }).click();
        await expect(card).toHaveCount(0);
        keptRepos(workspace).run("Projects/shop", ["branch", "-qD", "crew-kept/SHOP-9"]);
        await aMoment(page);
        await groupCard(screen);
        await expect(card.getByRole("heading", { name: "Side projects" })).toBeVisible();
        await expect(card).not.toContainText("Discarded work that is kept");
      },
      threeDiscarded,
    );
  });

  test("Delete asks once more, and then that work alone is gone", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { fake, work, workspace } = crew;
        const repos = keptRepos(workspace);
        const screen = await crew.screen();
        const card = await groupCard(screen);
        const rows = rowsOf(card);
        await expect(rows).toHaveCount(3);
        const [shop, quiz] = ["Projects/shop", "Projects/quizlab"].map((root) => hiddenRefs(workspace, root));
        const [first, third] = [rows.filter({ hasText: "SHOP-9" }), rows.filter({ hasText: "SHOP-3" })];
        // A double-click asks and does not answer.
        await first.getByRole("button", { name: /^Delete/ }).dblclick();
        await expect(first.getByRole("alert")).toHaveText("This deletes the work of this task for good. It cannot be undone. Press Delete again to do it.");
        expect(callsOf(crew, "work.deleteKept")).toEqual([]);
        await screen.getByRole("button", { name: "Waiting on you" }).click();
        await atEachWidth(page, fake, card, info, "group-delete");
        // The question is of one at a time.
        await aMoment(page);
        await third.getByRole("button", { name: /^Delete/ }).click();
        await expect(card.getByRole("alert")).toHaveCount(1);
        await expect(third.getByRole("alert")).toBeVisible();

        const locked = join(workspace, "Projects/shop/.git/refs/infinitary/kept/c31f0a96.lock");
        await writeFile(locked, "");
        await aMoment(page);
        await third.getByRole("button", { name: /^Delete/ }).click();
        await expect(third.getByRole("alert")).toHaveText("Nothing was deleted: another program holds the git of Shop. Try again in a moment.");
        await card.screenshot({ path: info.outputPath("group-delete-refused.png") });
        expect(hiddenRefs(workspace, "Projects/shop")).toBe(shop);
        await rm(locked);
        // It asks again.
        await aMoment(page);
        await third.getByRole("button", { name: /^Delete/ }).click();
        await expect(third.getByRole("alert")).toContainText("Press Delete again");
        await aMoment(page);
        await third.getByRole("button", { name: /^Delete/ }).click();
        await expect(rows).toHaveCount(2);
        await expect(third).toHaveCount(0);
        expect(hiddenRefs(workspace, "Projects/shop")).toBe(shop?.split("\n").filter((line) => !line.includes("c31f0a96")).join("\n"));
        expect(hiddenRefs(workspace, "Projects/quizlab")).toBe(quiz);
        expect(repos.branches("Projects/shop")).toEqual(["main"]);

        work.instead["work.deleteKept"] = GONE;
        await first.getByRole("button", { name: /^Delete/ }).click();
        await aMoment(page);
        await first.getByRole("button", { name: /^Delete/ }).click();
        await expect(first.getByRole("alert")).toHaveText("Nothing was deleted: the crew of this group is not running.");
      },
      threeDiscarded,
    );
  });

  test("many are deleted at once, and what could not be stays with the reason", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { fake, work, workspace } = crew;
        const screen = await crew.screen();
        const card = await groupCard(screen);
        const rows = rowsOf(card);
        await expect(rows).toHaveCount(14);
        const all = card.getByRole("button", { name: "Delete all" });
        await all.click();
        await expect(card.getByRole("alert")).toHaveText("This deletes the work of all 14 tasks for good. It cannot be undone. Press Delete all again to do it.");
        await screen.getByRole("button", { name: "Waiting on you" }).click();
        await atEachWidth(page, fake, card, info, "group-many");
        // Any other press takes the question back.
        await aMoment(page);
        await rows.nth(0).getByRole("button", { name: /^Delete/ }).click();
        await expect(card.getByRole("alert")).toContainText("the work of this task");
        await card.getByRole("combobox", { name: "QuizLab" }).selectOption("read-only");
        await expect(card.getByRole("combobox", { name: "QuizLab" })).toBeEnabled();
        await aMoment(page);
        await all.click();
        await expect(card.getByRole("alert")).toContainText("all 14 tasks");
        await aMoment(page);
        await all.click();
        await expect(rows).toHaveCount(1);
        await expect(card.getByRole("alert")).toHaveText("1 of 14 was not deleted: the crew may only read in QuizLab. Open it for work first.");
        await card.screenshot({ path: info.outputPath("group-many-left.png") });
        expect(callsOf(crew, "work.deleteKept")).toHaveLength(1);
        expect(hiddenRefs(workspace, "Projects/shop")).toBe("");
        expect(hiddenRefs(workspace, "Projects/quizlab")).toContain("4b0d7e21");
        expect(work.asked.filter(([method]) => method === "work.bringBack")).toEqual([]);
      },
      async (engine, workspace) => {
        await threeDiscarded(engine, workspace);
        const repos = keptRepos(workspace);
        for (let at = 10; at < 21; at++) repos.keep("Projects/shop", `a0b1c2${at}`, Date.now() - at * DAY);
      },
    );
  });

  test("with nothing kept there is no list, and a project that can't be read is named", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { work } = crew;
        const card = await groupCard(await crew.screen());
        await expect.poll(() => callsOf(crew, "work.kept").length).toBeGreaterThan(0);
        await expect(card.getByRole("heading", { name: "Side projects" })).toBeVisible();
        await expect(card).not.toContainText("Discarded work that is kept");
        work.instead["work.kept"] = () => Promise.resolve({ kept: [], more: 2, unread: [{ projectId: "p-quiz", reason: "git could not look" }] });
        await work.ask("work.choose", { groupId: GROUP, projectId: "p-shop", runsBrowsers: true });
        await expect(card).toContainText("QuizLab could not be read, so what is kept there is not listed.");
        await card.screenshot({ path: info.outputPath("group-unread.png") });
      },
      async (engine, workspace) => void (await fourProjects(engine, workspace)),
    );
  });
});

test.describe("checks that start a browser", () => {
  test.use({ deviceScaleFactor: 2 });
  const tick = (card: Locator, project: string) => card.getByRole("checkbox", { name: new RegExp(`^${project}: Its checks start a browser or an app`) });

  test("a tick under each open project holds at once, and the note names the read-only one", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const { fake, lock, work, workspace } = crew;
        const screen = await crew.screen();
        const card = await groupCard(screen);
        await expect(card.getByRole("checkbox")).toHaveCount(3);
        await expect(tick(card, "Notes")).toHaveCount(0);
        await expect(card.getByText(/^Notes is read-only: Crew keeps every command/)).toHaveCount(1);
        const shop = tick(card, "Shop");
        await expect(shop).toBeEnabled();
        await expect(shop).not.toBeChecked();
        await shop.dblclick();
        await expect(shop).toBeChecked();
        await expect(card).toContainText("Its checks start a browser or an app. Notes is looked through after each turn here.");
        await expect.poll(() => lock.isUnlockedIn(join(workspace, "Projects/shop"))).toBe(true);
        expect(lock.isUnlockedIn(join(workspace, "Projects/quizlab"))).toBe(false);
        expect(callsOf(crew, "work.choose")).toEqual([{ groupId: GROUP, projectId: "p-shop", runsBrowsers: true }]);

        // Another screen chooses for another project.
        await work.ask("work.choose", { groupId: GROUP, projectId: "p-quiz", runsBrowsers: true });
        await expect(tick(card, "QuizLab")).toBeChecked();
        await aMoment(page);
        await tick(card, "QuizLab").click();
        await expect(tick(card, "QuizLab")).not.toBeChecked();
        await expect.poll(() => lock.isUnlockedIn(join(workspace, "Projects/quizlab"))).toBe(false);

        await screen.getByRole("button", { name: "Waiting on you" }).click();
        await atEachWidth(page, fake, card, info, "tick");

        // Without a read-only project there is no guard, and nothing to choose.
        await card.getByRole("combobox", { name: "Notes" }).selectOption("open");
        await expect(card.getByRole("checkbox")).toHaveCount(0);
        await expect(card).not.toContainText("read-only: Crew keeps");
        await card.getByRole("combobox", { name: "Recipes" }).selectOption("read-only");
        await expect(card.getByText(/^Recipes is read-only: Crew keeps every command/)).toHaveCount(1);
        await expect(shop).toBeChecked();
      },
      async (engine, workspace) => void (await fourProjects(engine, workspace)),
    );
  });

  test("a press that is refused or fails puts the tick back and says why under it", async ({ page }, info) => {
    await withOwnCrew(
      page,
      async (crew) => {
        const card = await groupCard(await crew.screen());
        const shop = tick(card, "Shop");
        await expect(shop).toBeEnabled();
        const answer = heldBack(crew, "work.choose");
        await shop.click();
        await expect(shop).toBeChecked();
        answer.refuse(new Error("EACCES: permission denied"));
        const said = card.getByRole("listitem").filter({ hasText: "Shop" }).getByRole("alert");
        await expect(said).toHaveText("The choice for Shop was not changed. Something went wrong in Crew.");
        await expect(shop).not.toBeChecked();
        crew.work.instead["work.choose"] = GONE;
        await aMoment(page);
        await shop.click();
        await expect(said).toHaveText("The choice for Shop was not changed: the crew of this group is not running, or Shop is not in the group any more.");
        await expect(shop).not.toBeChecked();
        await card.screenshot({ path: info.outputPath("tick-refused.png") });
      },
      async (engine, workspace) => void (await fourProjects(engine, workspace)),
    );
  });
});
