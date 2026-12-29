// The Owner comes to a Group Leader's screen from the First Mate's: the route names the card, and the screen opens it.

import { expect, type FrameLocator, test } from "@playwright/test";

import { type FakeEngine, FEE, PLAN } from "../src/backend/engine/engineCards.fixture";
import { withOwnCrew } from "./support/ownCrew";

const ANSWERS = ["By weight", "Flat rate"];
const GONE = "This card does not wait for you any more.";
const twoCards = (engine: FakeEngine): void => {
  engine.open = [FEE, PLAN];
};
const fee = (screen: FrameLocator) => screen.getByRole("button", { name: "Flat rate" });
const trip = (screen: FrameLocator) => screen.getByRole("status").filter({ hasText: "Side projects, Group Leader" });

test("the card of the route is open on a fresh screen, and on one that is there already", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async ({ screen: show, fake }) => {
      const screen = await show(`card/${FEE.id}/1`);
      await expect(trip(screen)).toHaveText("First Mate→Side projects, Group Leader");
      for (const name of ANSWERS) await expect(screen.getByRole("button", { name })).toBeVisible();
      await page.screenshot({ path: info.outputPath("arrives.png") });
      // The line goes, and the Owner stays with the group and its card.
      await expect(trip(screen)).toHaveCount(0);
      await expect(fee(screen)).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(fee(screen)).toHaveCount(0);
      const place = fake.screenOpens.length;
      // Without a route the screen comes as it was left.
      await show();
      expect(fake.screenOpens).toHaveLength(place + 1);
      await expect(screen.getByRole("heading", { name: "Side projects" })).toBeVisible();
      await expect(fee(screen)).toHaveCount(0);

      // The same card again, on a way of its own.
      await show(`card/${FEE.id}/2`);
      await expect(trip(screen)).toBeVisible();
      await expect(fee(screen)).toBeVisible();
    },
    twoCards,
  );
});

test("a card that waits no more leaves the screen as it is, which says so", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async ({ screen: show }) => {
      const screen = await show("card/card-gone/1");
      await expect(screen.getByText(GONE)).toBeVisible();
      await expect(screen.getByRole("complementary", { name: "Waiting on you" })).toBeVisible();
      await expect(fee(screen)).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("gone.png") });
    },
    twoCards,
  );
});

test("to the group alone it opens no card, and holds still for who wants no motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withOwnCrew(
    page,
    async ({ screen: show }) => {
      const screen = await show("from-first-mate/1");
      await expect(trip(screen)).toBeVisible();
      expect(await screen.locator("html").evaluate(() => document.getAnimations().filter(({ playState }) => playState === "running").length)).toBe(0);
      await expect(fee(screen)).toHaveCount(0);
    },
    twoCards,
  );
});

test("a message the First Mate brought says so over the message box", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ screen: show }) => {
      const screen = await show();
      const lines = screen.getByRole("paragraph").filter({ hasText: /^(you|Group Leader)/ });
      await expect(lines).toHaveText(["you, via First MateFix the price.", "Group LeaderOn it."]);
    },
    (engine) => {
      engine.answers["inf:conversation:last-turn"] = () => ({ askId: "ask-1", you: "Fix the price.", reply: { text: "On it." } });
    },
    {},
    (_groupId, askId) => askId === "ask-1",
  );
});
