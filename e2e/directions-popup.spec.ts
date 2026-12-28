// The Directions button and popup of a Group Leader's screen, over Crew's real backend and its files.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type FrameLocator, type Locator, test as base } from "@playwright/test";

import { aMoment } from "./support/pace";
import { resize } from "./support/resize";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, withCrewWindow } from "./support/window";

const GROUP = { id: "g-shop", name: "Shop" };

const test = base.extend<{ crew: CrewWindow }>({
  crew: async ({ page }, use) => withCrewWindow(page, use, undefined, { group: GROUP }),
});

const LISTS = {
  everywhere: ["Write cards in plain words, with the decision first.", "Never start more than five crewmates at once."],
  group: [
    "Ask before you change how a screen looks. [project: QuizLab (quizlab); new; suggested by the first mate: Two merges were sent back because the look had changed.]",
    "Give every task on the price list the Hard difficulty. [new; suggested by the crewmate of QUIZ-3: Two Normal tasks broke it and had to be redone.]",
    "Merge without asking when the risk chart is low on everything.",
    "Run only the tests a change touches. [project: QuizLab (quizlab)]",
    "Send me one summary in the evening. [first mate only]",
  ],
};

const everywhereFile = ({ workspace }: CrewWindow): string => join(workspace, "Apps/pomade-crew/DIRECTIONS.md");
const groupFile = ({ workspace }: CrewWindow): string => join(workspace, "Apps/pomade-crew/groups", GROUP.id, "DIRECTIONS.md");

async function write(file: string, items: readonly string[]): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, items.map((item) => `- ${item}\n`).join(""));
}

const openScreen = async ({ page, fake }: CrewWindow): Promise<FrameLocator> => (await screenPlace(page, fake)).open(GROUP.id);

async function openPopup(crew: CrewWindow): Promise<{ screen: FrameLocator; button: Locator; popup: Locator }> {
  const screen = await openScreen(crew);
  const button = screen.getByRole("button", { name: /^Directions/ });
  await button.click();
  return { screen, button, popup: screen.getByRole("region", { name: "Directions: Shop and every group" }) };
}

/** In a narrow window the list on the right leaves the popup no room. */
async function makeRoom(screen: FrameLocator, width: number): Promise<void> {
  if (width < 600) await screen.getByRole("button", { name: /^Waiting on you/ }).click();
}

const part = (popup: Locator, name: string): Locator => popup.getByRole("region", { name, exact: true });

test("new lines are counted apart from what waits; one is kept, one dismissed and one deleted, and the files follow", async ({ crew }, info) => {
  await write(everywhereFile(crew), LISTS.everywhere);
  await write(groupFile(crew), LISTS.group);
  const { screen, button, popup } = await openPopup(crew);
  await expect(button).toHaveText("Directions2");
  await expect(screen.getByRole("button", { name: /^Waiting on you/ })).toHaveText("Waiting on you");
  const fresh = part(popup, "New, already in use");
  await expect(fresh.getByRole("listitem")).toHaveCount(2);
  await expect(fresh.getByRole("listitem").first()).toContainText("Two merges were sent back because the look had changed.Project QuizLab · suggested by Group Leader");
  await expect(fresh.getByRole("listitem").nth(1)).toContainText("The whole Shop group · suggested by QUIZ-3, through the Group Leader");
  await expect(popup.getByRole("heading")).toHaveText(["New, already in use", "Every group", "The whole Shop group", "Project QuizLab", "Group Leader only"]);
  await expect(popup.getByText("Double-click one to change it. To add one, tell the Group Leader.")).toBeVisible();
  await crew.page.screenshot({ path: info.outputPath("new-lines.png") });

  await fresh.getByRole("button", { name: /^Keep: Ask before/ }).click();
  await expect(part(popup, "Project QuizLab").getByRole("listitem")).toHaveText([/^Ask before you change how a screen looks\./, /^Run only the tests/]);
  await expect(button).toHaveText("Directions1");
  expect(await readFile(groupFile(crew), "utf8")).toContain("- Ask before you change how a screen looks. [project: QuizLab (quizlab)]\n");

  await fresh.getByRole("button", { name: /^Dismiss: Give every task/ }).click();
  await expect(screen.getByRole("status")).toHaveText("Removed. The Group Leader will not suggest it again.");
  await expect(fresh).toHaveCount(0);
  await expect(button).toHaveText("Directions");

  // Shown to the pointer on its line, and to the keyboard.
  const line = part(popup, "Every group").getByRole("listitem").nth(1);
  const remove = line.getByRole("button", { name: /^Delete: Never start/ });
  await popup.getByText("Double-click one to change it. To add one, tell the Group Leader.").hover();
  await expect(remove).toHaveCSS("opacity", "0");
  await line.hover();
  await expect(remove).toHaveCSS("opacity", "1");
  await crew.page.screenshot({ path: info.outputPath("reviewed.png") });
  await popup.getByText("Double-click one to change it. To add one, tell the Group Leader.").hover();
  await part(popup, "Every group").getByRole("button", { name: /^Delete: Write cards/ }).focus();
  for (const name of [/^Edit: Never start/, /^Move to Shop: Never start/, /^Delete: Never start/]) {
    await crew.page.keyboard.press("Tab");
    await expect(line.getByRole("button", { name })).toBeFocused();
  }
  await expect(remove).toHaveCSS("opacity", "1");
  await crew.page.keyboard.press("Enter");
  await expect(line).toHaveCount(0);
  expect(await readFile(everywhereFile(crew), "utf8")).toBe(`- ${LISTS.everywhere[0]}\n`);
  expect(await readFile(groupFile(crew), "utf8")).not.toContain("Give every task");
  await expect(popup.getByRole("alert")).toHaveCount(0);

  // The Group Leader reads what was turned down, and cannot suggest it again.
  const again = await crew.crew(["direction", "add", "--scope", "everywhere", "--text", "Never start more than five crewmates at once", "--why", "Too many."]);
  expect(again).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("The captain deleted this direction before") });
});

test("a line that comes while the popup is open is shown and counted", async ({ crew }) => {
  const { button, popup } = await openPopup(crew);
  await expect(popup.getByText("No directions yet.")).toBeVisible();
  await expect(button).toHaveText("Directions");
  expect(await crew.crew(["direction", "add", "--scope", "group", "--text", "Check each price twice.", "--why", "One was wrong."])).toMatchObject({ exitCode: 0 });
  await expect(part(popup, "New, already in use").getByRole("listitem")).toContainText("Check each price twice.One was wrong.");
  await expect(button).toHaveText("Directions1");
  await expect(popup.getByText("No directions yet.")).toHaveCount(0);

  // By hand in the file, which is approved.
  await writeFile(groupFile(crew), "- Bake at six.\n");
  await expect(part(popup, "The whole Shop group").getByRole("listitem")).toContainText("Bake at six.");
  await expect(popup.getByRole("listitem")).toHaveCount(1);
  await expect(button).toHaveText("Directions");
});

test("a press on a line that was changed meanwhile does nothing, says why, and the list shows what there is", async ({ crew }) => {
  await write(groupFile(crew), ["Check each price twice. [new; suggested by the first mate: One was wrong.]"]);
  const { deafen } = await crew.withDeafFrames();
  const { screen, popup } = await openPopup(crew);
  const keep = popup.getByRole("button", { name: /^Keep: Check each price twice/ });
  await expect(keep).toBeVisible();
  await deafen(screen);
  await write(groupFile(crew), ["Check each price three times. [new; suggested by the first mate: One was wrong.]"]);
  await keep.click();
  await expect(popup.getByRole("alert")).toHaveText("The line was not kept: it was changed or removed meanwhile. The list shows what there is now.");
  await expect(part(popup, "New, already in use").getByRole("listitem")).toContainText("Check each price three times.");
  expect(await readFile(groupFile(crew), "utf8")).toContain("three times. [new;");
  await popup.getByRole("button", { name: /^Keep: Check each price three/ }).click();
  await expect(part(popup, "The whole Shop group").getByRole("listitem")).toContainText("three times.");
  await expect(popup.getByRole("alert")).toHaveCount(0);
});

const LONG =
  "Before a crewmate touches the checkout, have it write down on its task which orders, refunds and gift cards the change can reach, which of them were tried by hand in https://shop.example.com/admin/orders?status=refunded&page=2&sort=created-at-descending, and what the numbers were before and after.";

const row = (popup: Locator, words: string | RegExp): Locator => popup.getByRole("listitem").filter({ hasText: words });
const fieldOf = (popup: Locator): Locator => popup.getByRole("textbox");
const bounds = async (what: Locator) => {
  const box = await what.boundingBox();
  if (!box) throw new Error("not on the screen");
  return box;
};

/** Drags a line to a part; `before` is done while it is held there. */
async function drag({ page }: CrewWindow, line: Locator, to: Locator, before: () => Promise<void> = async () => {}): Promise<void> {
  const [from, at] = [await bounds(line), await bounds(to)];
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + at.height / 2, { steps: 8 });
  await before();
  await page.mouse.up();
}

for (const width of [1280, 374]) {
  test(`a line is changed in its place, by the mouse and by the keyboard, and nothing around it moves, ${width} px`, async ({ crew }, info) => {
    const { page } = crew;
    await write(everywhereFile(crew), LISTS.everywhere);
    await mkdir(dirname(groupFile(crew)), { recursive: true });
    await writeFile(groupFile(crew), `# Ours\n\nMy own words.\n\n* ${LONG}\n  \n1. ${LISTS.group[0]}\n\n> A quote.\n\n- Lost. [project: Nowhere (nowhere)]\n`);
    const { screen, popup } = await openPopup(crew);
    await resize(page, crew.fake, { width, height: 720 });
    await makeRoom(screen, width);
    const line = row(popup, /^Before a crewmate/);
    await line.hover();
    await page.screenshot({ path: info.outputPath("hover.png") });
    const [box, last] = [await bounds(line), row(popup, "Lost.")];
    const lastAt = await bounds(last);

    await line.getByText("Before a crewmate").dblclick({ position: { x: 20, y: 8 } });
    await expect(fieldOf(popup)).toBeFocused();
    expect(await bounds(line)).toEqual(box);
    expect(await bounds(last)).toEqual(lastAt);
    expect(await fieldOf(popup).evaluate((field: HTMLTextAreaElement) => [field.selectionStart, field.selectionEnd, field.scrollHeight <= field.clientHeight + 1])).toEqual([6, 6, true]);
    await expect(popup.getByText("Enter saves, Esc leaves it as it was.")).toBeVisible();
    await page.screenshot({ path: info.outputPath("field.png") });

    // Esc puts back what was there, and closes no popup; so does a text that is left empty.
    const file = await readFile(groupFile(crew), "utf8");
    await page.keyboard.type(" long");
    await expect(fieldOf(popup)).toHaveValue(/^Before long a crewmate/);
    await page.keyboard.press("Escape");
    await expect(fieldOf(popup)).toHaveCount(0);
    await expect(line).toContainText(LONG);
    await expect(line.getByRole("button", { name: /^Edit/ })).toBeFocused();
    await aMoment(page);
    await page.keyboard.press("Enter");
    await fieldOf(popup).fill("  ");
    await page.keyboard.press("Enter");
    await expect(line).toContainText(LONG);
    await expect(popup).toBeVisible();
    expect(await readFile(groupFile(crew), "utf8")).toBe(file);

    // By the keyboard alone, over a new line of one project: it is approved, and stays that project's.
    await row(popup, /^Ask before you change/).getByRole("button", { name: /^Edit/ }).focus();
    await aMoment(page);
    await page.keyboard.press("Enter");
    await expect(fieldOf(popup)).toBeFocused();
    await expect(fieldOf(popup)).toHaveValue("Ask before you change how a screen looks.");
    await page.screenshot({ path: info.outputPath("new-field.png") });
    await page.keyboard.type(" Always.");
    await page.keyboard.press("Enter");
    const ours = part(popup, "Project QuizLab").getByRole("listitem");
    await expect(ours).toHaveText("Ask before you change how a screen looks. Always.×");
    await expect(ours.getByRole("button", { name: /^Edit/ })).toBeFocused();
    await expect(part(popup, "New, already in use")).toHaveCount(0);
    expect(await readFile(groupFile(crew), "utf8")).toBe(file.replace(LISTS.group[0] ?? "", "Ask before you change how a screen looks. Always. [project: QuizLab (quizlab)]"));

    // A press elsewhere saves, also one that does something with another line.
    await row(popup, "Lost.").getByText("Lost.").dblclick();
    await fieldOf(popup).fill("Found.");
    await row(popup, /^Write cards/).hover();
    await popup.getByRole("button", { name: /^Delete: Write cards/ }).click();
    await expect(row(popup, "Found.")).toBeVisible();
    await expect(row(popup, /^Write cards/)).toHaveCount(0);
    expect(await readFile(groupFile(crew), "utf8")).toContain("\n- Found. [project: Nowhere (nowhere)]\n");
    await expect(popup.getByRole("alert")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("saved.png") });
  });

  test(`a line is dragged to all groups and back, ${width} px`, async ({ crew }, info) => {
    const { page } = crew;
    await write(groupFile(crew), ["Check each price twice. [new; suggested by the first mate: One was wrong.]", LONG, "Send me one summary. [first mate only]"]);
    const { screen, popup } = await openPopup(crew);
    await resize(page, crew.fake, { width, height: 720 });
    await makeRoom(screen, width);
    const [all, own] = [part(popup, "Every group"), part(popup, "The whole Shop group")];
    await expect(all).toContainText("None yet.");
    await drag(crew, row(own, /^Before/), all, async () => {
      await expect(all).toHaveAttribute("data-over");
      await page.screenshot({ path: info.outputPath("over.png") });
    });
    await expect(screen.getByRole("status")).toHaveText("Moved. It is for all groups now.");
    await expect(all.getByRole("listitem")).toContainText(LONG);
    await expect(own).toContainText("None yet.");
    expect(await readFile(everywhereFile(crew), "utf8")).toContain(`\n- ${LONG}\n`);
    expect(await readFile(groupFile(crew), "utf8")).not.toContain("Before a crewmate");

    // Esc, and a release anywhere else, leave it where it is.
    await drag(crew, row(all, /^Before/), own, async () => {
      await page.keyboard.press("Escape");
      await expect(own).not.toHaveAttribute("data-takes");
    });
    await drag(crew, row(all, /^Before/), part(popup, "Group Leader only"));
    await expect(all.getByRole("listitem")).toHaveCount(1);
    await expect(popup).toBeVisible();

    await drag(crew, row(all, /^Before/), own);
    await expect(screen.getByRole("status")).toHaveText("Moved. It is for Shop only now, and no longer for the other groups.");
    await expect(own.getByRole("listitem")).toContainText(LONG);
    await expect(all).toContainText("None yet.");

    // A new one is approved by it, also on the part it is for already.
    await drag(crew, row(popup, /^Check each price/), own);
    await expect(own.getByRole("listitem")).toHaveCount(2);
    expect(await readFile(groupFile(crew), "utf8")).toContain("- Check each price twice.\n");
    await expect(popup.getByRole("alert")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("moved.png") });
  });
}

test("a line is moved both ways by the keyboard, and one for a project or the Group Leader has no such button", async ({ crew }) => {
  const { page } = crew;
  await write(groupFile(crew), ["Be brief.", "Run few tests. [project: QuizLab (quizlab)]", "Send me one summary. [first mate only]"]);
  const { popup } = await openPopup(crew);
  await popup.getByRole("button", { name: "Move to all groups: Be brief." }).focus();
  await page.keyboard.press("Enter");
  const back = part(popup, "Every group").getByRole("button", { name: "Move to Shop: Be brief." });
  await expect(back).toBeFocused();
  await aMoment(page);
  await page.keyboard.press("Enter");
  await expect(part(popup, "The whole Shop group").getByRole("button", { name: "Move to all groups: Be brief." })).toBeFocused();
  await expect(popup.getByRole("button", { name: /^Move to/ })).toHaveCount(1);
});

test("words for a line that another hand changed meanwhile are not saved, and both are shown", async ({ crew }, info) => {
  await write(groupFile(crew), ["Be brief.", "Check each price twice."]);
  const { popup } = await openPopup(crew);
  await popup.getByText("Check each price twice.").dblclick();
  await write(groupFile(crew), ["Be brief.", "Check each price three times."]);
  // The field stays while the list goes on under it.
  await expect(row(popup, "three times.")).toBeVisible();
  await expect(fieldOf(popup)).toBeFocused();
  await fieldOf(popup).fill("Check no price.");
  await crew.page.keyboard.press("Enter");
  const alert = popup.getByRole("alert");
  await expect(alert.locator("p")).toHaveText(["Your words were not saved: the direction was changed meanwhile. It now says: “Check each price three times.”", "You wrote: “Check no price.”"]);
  await expect(popup.getByRole("listitem")).toHaveCount(2);
  await crew.page.screenshot({ path: info.outputPath("clash.png") });
  expect(await readFile(groupFile(crew), "utf8")).toBe("- Be brief.\n- Check each price three times.\n");

  // What cannot be saved stays in the field, with the reason.
  await popup.getByText("Check each price three times.", { exact: true }).dblclick();
  await fieldOf(popup).fill("be BRIEF");
  await crew.page.keyboard.press("Enter");
  await expect(alert).toHaveText("Your words were not saved. There is another direction with these words.");
  await expect(fieldOf(popup)).toBeFocused();
  await expect(fieldOf(popup)).toHaveValue("be BRIEF");
  await crew.page.keyboard.press("Escape");
  await expect(row(popup, "three times.")).toBeVisible();
});
