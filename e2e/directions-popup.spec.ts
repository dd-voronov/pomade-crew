// The Directions button and popup of a first mate's screen, over Crew's real backend and its files.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type FrameLocator, type Locator, test as base } from "@playwright/test";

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

const part = (popup: Locator, name: string): Locator => popup.getByRole("region", { name, exact: true });

test("new lines are counted apart from what waits; one is kept, one dismissed and one deleted, and the files follow", async ({ crew }, info) => {
  await write(everywhereFile(crew), LISTS.everywhere);
  await write(groupFile(crew), LISTS.group);
  const { screen, button, popup } = await openPopup(crew);
  await expect(button).toHaveText("Directions2");
  await expect(screen.getByRole("button", { name: /^Waiting on you/ })).toHaveText("Waiting on you");
  const fresh = part(popup, "New, already in use");
  await expect(fresh.getByRole("listitem")).toHaveCount(2);
  await expect(fresh.getByRole("listitem").first()).toContainText("Two merges were sent back because the look had changed.Project QuizLab · suggested by First mate");
  await expect(fresh.getByRole("listitem").nth(1)).toContainText("The whole Shop group · suggested by QUIZ-3, through the first mate");
  await expect(popup.getByRole("heading")).toHaveText(["New, already in use", "Every group", "The whole Shop group", "Project QuizLab", "First mate only"]);
  await expect(popup.getByText("To add or change one, tell the first mate.")).toBeVisible();
  await crew.page.screenshot({ path: info.outputPath("new-lines.png") });

  await fresh.getByRole("button", { name: /^Keep: Ask before/ }).click();
  await expect(part(popup, "Project QuizLab").getByRole("listitem")).toHaveText([/^Ask before you change how a screen looks\./, /^Run only the tests/]);
  await expect(button).toHaveText("Directions1");
  expect(await readFile(groupFile(crew), "utf8")).toContain("- Ask before you change how a screen looks. [project: QuizLab (quizlab)]\n");

  await fresh.getByRole("button", { name: /^Dismiss: Give every task/ }).click();
  await expect(screen.getByRole("status")).toHaveText("Removed. The first mate will not suggest it again.");
  await expect(fresh).toHaveCount(0);
  await expect(button).toHaveText("Directions");

  // Shown to the pointer on its line, and to the keyboard.
  const line = part(popup, "Every group").getByRole("listitem").nth(1);
  const remove = line.getByRole("button", { name: /^Delete: Never start/ });
  await popup.getByText("To add or change one, tell the first mate.").hover();
  await expect(remove).toHaveCSS("opacity", "0");
  await line.hover();
  await expect(remove).toHaveCSS("opacity", "1");
  await crew.page.screenshot({ path: info.outputPath("reviewed.png") });
  await popup.getByText("To add or change one, tell the first mate.").hover();
  await part(popup, "Every group").getByRole("button", { name: /^Delete: Write cards/ }).focus();
  await crew.page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await expect(remove).toHaveCSS("opacity", "1");
  await crew.page.keyboard.press("Enter");
  await expect(line).toHaveCount(0);
  expect(await readFile(everywhereFile(crew), "utf8")).toBe(`- ${LISTS.everywhere[0]}\n`);
  expect(await readFile(groupFile(crew), "utf8")).not.toContain("Give every task");
  await expect(popup.getByRole("alert")).toHaveCount(0);

  // The first mate reads what was turned down, and cannot suggest it again.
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
