// Cards of the crew's own sessions, on the screens of every other card.

import { expect, test } from "@playwright/test";

import { answerFee, ENDED, FEE, FEE_CHANGED, PLAN, STUCK } from "../src/backend/engine/engineCards.fixture";
import { withOwnCrew } from "./support/ownCrew";

for (const theme of ["light", "dark"] as const)
  test(`each state has its words in the list and on the card, ${theme}`, async ({ page }, info) => {
    await withOwnCrew(
      page,
      async ({ fake, panel, tab, page }) => {
        fake.setTheme(theme);
        await expect(panel.locator("html")).toHaveAttribute("data-theme", theme);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
        const rows = panel.getByRole("region", { name: "Cards" }).getByRole("listitem");
        await expect(rows).toHaveCount(3);
        await expect(rows.nth(0)).toContainText("SHOP-9 has said nothing for 80 minutes");
        await expect(rows.nth(0).getByRole("img", { name: "From Crew itself" })).toBeVisible();
        await expect(rows.nth(1)).toContainText("Changed");
        await expect(rows.nth(2)).toContainText("Ended");

        await rows.nth(0).click();
        await expect(tab.getByRole("heading", { name: String(STUCK.title) })).toBeVisible();
        await expect(tab.getByRole("button", { name: "Comment" })).toHaveCount(0);
        await picture("crew");

        await rows.nth(1).click();
        await expect(tab.getByRole("status").first()).toContainText("1 part new.");
        await expect(tab.frameLocator("iframe").locator("[data-crew-new]")).toHaveText("Flat rate is simpler.");
        await picture("changed");

        await rows.nth(2).click();
        await expect(tab.getByRole("status").first()).toHaveText("Ended. The crewmate withdrew it: the brand has one.");
        await picture("ended");

        // Last: the panel follows the project that the session's tab opens in.
        await rows.nth(0).click();
        await tab.getByRole("button", { name: "Open session" }).click();
        await expect.poll(() => fake.openedTabs.at(-1)).toMatchObject({ tabKind: "session", route: expect.stringMatching(/^session\//) as unknown });
      },
      (engine) => {
        engine.open = [STUCK, FEE_CHANGED, ENDED, PLAN];
      },
    );
  });

test("an answer reaches the engine once and leaves the list", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ engine, panel, tab, news }) => {
      engine.answers["inf:cards:act"] = () => {
        answerFee(engine);
        news();
        return { effect: "answered" };
      };
      await panel.getByText(String(FEE.title)).click();
      await tab.getByRole("textbox", { name: "Anything to add?" }).fill("Until spring");
      await tab.getByRole("button", { name: "Flat rate" }).click();
      await expect(tab.getByText("You chose Flat rate")).toBeVisible();
      await expect(panel.getByText("No cards are waiting on you.")).toBeVisible();
      const presses = engine.asked.filter(([request]) => request === "inf:cards:act");
      expect(presses).toHaveLength(1);
      expect(presses[0]?.slice(1, 4)).toEqual([FEE.id, "flat", "chrome"]);
    },
    (engine) => {
      engine.open = [FEE];
    },
  );
});

test("a card that changed meanwhile keeps the press and the words", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ engine, panel, tab }) => {
      await panel.getByText(String(FEE.title)).click();
      const field = tab.getByRole("textbox", { name: "Anything to add?" });
      await field.fill("Until spring");
      // No news of it reached the page.
      engine.open = [FEE_CHANGED];
      await tab.getByRole("button", { name: "Flat rate" }).click();
      await expect(tab.getByRole("status").first()).toContainText("Changed");
      await expect(field).toHaveValue("Until spring");
      expect(engine.asked.filter(([request]) => request === "inf:cards:act")).toEqual([]);
    },
    (engine) => {
      engine.open = [FEE];
    },
  );
});

test("an answer nobody read waits under Answered until Continue", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async ({ fake, panel, tab, page }) => {
      await panel.getByRole("button", { name: "Answered" }).click();
      await expect(panel.getByText("1 waits")).toBeVisible();
      await panel.getByText(String(FEE.title)).click();
      await expect(tab.getByRole("status").first()).toContainText("Your answer waits. Pomade was closed before the crewmate read it.");
      await expect(tab.getByRole("button", { name: "Continue" })).toBeVisible();
      await page.screenshot({ path: info.outputPath("held-light.png") });
      fake.setTheme("dark");
      await expect(tab.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.screenshot({ path: info.outputPath("held-dark.png") });
    },
    (engine) => {
      engine.open = [PLAN];
      answerFee(engine, { unheard: true });
      engine.waiting = [{ lane: "9f2c1a7b", title: "Shipping", crashed: false }];
    },
  );
});
