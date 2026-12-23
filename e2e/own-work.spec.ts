// How the work of the crew's own sessions lands, on the screen: the copies of private files that a merge leaves out, and
// what the crew may do in a project.

import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { type FakeEngine, MERGE } from "../src/backend/engine/engineCards.fixture";
import { withOwnCrew } from "./support/ownCrew";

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
