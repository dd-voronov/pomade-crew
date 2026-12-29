// The map of a crew with team leads: who stands on it, folding and unfolding, its size and the summaries.

import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";

import type { FakeEngine } from "../src/backend/engine/engineCards.fixture";
import { CROWD, MAP, setCrew, SPECIALISTS, STATES, type Unit } from "./support/leadsCrew";
import { type OwnCrew, withOwnCrew } from "./support/ownCrew";

const crewList = (screen: FrameLocator): Locator => screen.getByRole("list", { name: "Crew" });
const unit = (screen: FrameLocator, name: RegExp): Locator => crewList(screen).getByRole("button", { name });
const units = (screen: FrameLocator): Locator => crewList(screen).getByRole("listitem");
const size = (screen: FrameLocator): Locator => screen.getByRole("group", { name: "Size of the crew" });
const lit = (screen: FrameLocator): Locator => screen.locator("path[data-lit]");
const THEME = /^A dark theme for the whole shop, team lead/;

const withCrew = (page: Page, crew: readonly Unit[], use: (crew: OwnCrew, screen: FrameLocator) => Promise<void>): Promise<void> =>
  withOwnCrew(page, async (own) => use(own, await own.screen()), (engine: FakeEngine) => setCrew(engine, crew));

/** Two that stand on each other, by their names; none when the map is clear. */
const overlaps = (screen: FrameLocator): Promise<string[]> =>
  units(screen).evaluateAll((all) => {
    const boxes = all.map((each) => ({ name: each.textContent, box: each.getBoundingClientRect() }));
    return boxes.flatMap(({ name, box }, at) => boxes.slice(at + 1).flatMap((other) => (box.left < other.box.right && other.box.left < box.right && box.top < other.box.bottom && other.box.top < box.bottom ? [`${name} / ${other.name}`] : [])));
  });
/** The units moved to their places. */
const settled = async (screen: FrameLocator): Promise<void> => expect.poll(() => crewList(screen).evaluate((list) => list.getAnimations({ subtree: true }).filter((each) => each instanceof CSSTransition).length)).toBe(0);

test("a team lead is one unit with its crew's size on a button, which unfolds the crew and folds it again", async ({ page }) => {
  await withCrew(page, MAP, async (_crew, screen) => {
    await expect(screen.getByText("6 working · 9 in the crew")).toBeVisible();
    await expect(units(screen)).toHaveCount(4);
    const lead = unit(screen, THEME);
    await expect(lead).toHaveAccessibleName("A dark theme for the whole shop, team lead, Shop, Waits for its crew, 4 of 6 done");
    await expect(lead).toContainText("4 of 6 · waits for its crew");
    await expect(unit(screen, /^Couriers see their next/)).toContainText("1 of 5 · reviews the list of stops of COUR-9");

    const button = unit(screen, /^Unfold the crew of 3$/);
    await button.click();
    await expect(units(screen)).toHaveCount(7);
    await expect(unit(screen, /^Fold the crew of 3$/)).toHaveAttribute("aria-expanded", "true");
    await expect(unit(screen, /^Order emails in dark/)).toHaveAccessibleName("Order emails in dark, Crewmate of team lead SHOP-21, Shop, Waits for its team lead");
    await settled(screen);
    expect(await overlaps(screen)).toEqual([]);

    // Resting on one of the crew lights the lines of its lead alone.
    await expect(lit(screen)).toHaveCount(0);
    await unit(screen, /^Product pages in dark/).hover();
    await expect(lit(screen)).toHaveCount(3);

    await unit(screen, /^Fold the crew of 3$/).click();
    await expect(units(screen)).toHaveCount(4);
    // Cmd and a click does the same as the button, and opens nothing.
    await lead.click({ modifiers: ["Meta"] });
    await expect(units(screen)).toHaveCount(7);
    await expect(screen.getByRole("button", { name: "Clear" })).toHaveCount(0);
  });
});

test("a click opens a lead's popup and one of its crew's, and the crew is still unfolded after it", async ({ page }) => {
  await withCrew(page, MAP, async (_crew, screen) => {
    await unit(screen, /^Unfold the crew of 3$/).click();
    await unit(screen, THEME).click();
    await expect(screen.getByRole("heading", { name: "A dark theme for the whole shop" })).toBeVisible();
    await screen.getByRole("button", { name: "Clear" }).click();
    await unit(screen, /^Basket and payment in dark/).click();
    await expect(screen.getByRole("heading", { name: "Basket and payment in dark" })).toBeVisible();
    await screen.getByRole("button", { name: "Clear" }).click();
    await expect(units(screen)).toHaveCount(7);
  });
});

test("the Group Leader's menu folds and unfolds all, and makes the crew smaller", async ({ page }) => {
  await withCrew(page, MAP, async (_crew, screen) => {
    const choose = async (name: string): Promise<void> => {
      await screen.getByRole("button", { name: "Group Leader actions" }).click();
      await screen.getByRole("menuitem", { name }).click();
    };
    await choose("Unfold all team leads");
    await expect(units(screen)).toHaveCount(9);
    await choose("Fold all team leads");
    await expect(units(screen)).toHaveCount(4);

    await expect(size(screen)).toHaveCount(0);
    await choose("Make the crew smaller");
    await expect(size(screen).getByRole("status")).toHaveText("Small");
    await expect(size(screen).getByRole("button", { name: "Fit" })).toHaveAttribute("aria-pressed", "false");
    await size(screen).getByRole("button", { name: "Smaller" }).click();
    await expect(size(screen).getByRole("status")).toHaveText("Icons");
    await expect(size(screen).getByRole("button", { name: "Smaller" })).toBeDisabled();
    await size(screen).getByRole("button", { name: "Fit" }).click();
    // The default again: no control.
    await expect(size(screen)).toHaveCount(0);
  });
});

test("a crew that has no room gets small by itself and scrolls, and a pinch or the control changes that", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 620 });
  await withCrew(page, CROWD, async (_crew, screen) => {
    await screen.getByRole("button", { name: /^Waiting on you/ }).click();
    await screen.getByRole("button", { name: "Group Leader actions" }).click();
    await screen.getByRole("menuitem", { name: "Unfold all team leads" }).click();
    await expect(units(screen)).toHaveCount(14);
    const control = size(screen);
    await expect(control.getByRole("status")).toHaveText("Small");
    await expect(control.getByRole("button", { name: "Fit" })).toHaveAttribute("aria-pressed", "true");
    await settled(screen);
    expect(await overlaps(screen)).toEqual([]);

    // Two fingers scroll.
    const last = unit(screen, /^Work with no connection/);
    await unit(screen, THEME).hover();
    await page.mouse.wheel(0, 900);
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(control.getByRole("status")).toHaveText("Small");
    // A pinch comes as a wheel with Ctrl.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -60);
    await page.keyboard.up("Control");
    await expect(control.getByRole("status")).toHaveText("Full");
    await expect(control.getByRole("button", { name: "Fit" })).toHaveAttribute("aria-pressed", "false");
  });
});

test("a summary tells a lead's plan, team and cost, and how far a crewmate's program is", async ({ page }) => {
  await withCrew(page, MAP, async (_crew, screen) => {
    const summary = screen.getByRole("tooltip");
    await unit(screen, THEME).hover();
    await expect(summary).toContainText("SHOP-21Waits for its crew");
    await expect(summary).toContainText("Plan4 of 6 done");
    await expect(summary).toContainText("Team2 of 3 at work");
    await expect(summary).toContainText("Cost$31.40 of $50");
    const research = unit(screen, /^Find the help pages/);
    await expect(research).toHaveAccessibleName("Find the help pages nobody reads any more, Shop, Its program works");
    await expect(research).toContainText("Research, 4 of 6 done");
    await research.hover();
    await expect(summary).toContainText("ProgramResearch, 4 of 6 done");
    await expect(summary).toContainText("ModelOpus 5.6, medium effort");
  });
});

test("a lead without a crew has the mark alone, and each state its words", async ({ page }) => {
  await withCrew(page, STATES, async (_crew, screen) => {
    const line = async (name: RegExp, words: string): Promise<void> => expect(unit(screen, name)).toContainText(words);
    await line(/^Customers write reviews/, "0 of 5 · needs your decision");
    await line(/^The help pages in Spanish/, "3 of 6 · paused by you, with its crew");
    await line(/^Count the shelves/, "4 of 6 · at its cost limit");
    await line(/^Pay with one press/, "5 of 5 · merged, waits for your test");
    await expect(unit(screen, /^Unfold the crew/)).toHaveCount(4);
    await unit(screen, /^The help pages in Spanish/).click({ modifiers: ["Meta"] });
    await expect(unit(screen, /^The chapter on payment/)).toHaveAccessibleName(/Paused with its team lead$/);
    await unit(screen, /^Count the shelves/).click({ modifiers: ["Meta"] });
    await expect(unit(screen, /^Count a whole shelf/)).toHaveAccessibleName(/Stopped at its team lead’s cost limit$/);
    await unit(screen, /^Pay with one press/).click({ modifiers: ["Meta"] });
    await expect(screen.getByText("SHOP-18 has nobody in its crew now")).toBeVisible();
    // The list says whose card it is.
    await expect(screen.getByRole("button", { name: /Who may write a review\?/ })).toContainText("Team lead · Shop");
  });
});

test("the keyboard goes from a lead to its button and its crew", async ({ page }) => {
  await withCrew(page, MAP, async (_crew, screen) => {
    await unit(screen, THEME).focus();
    await page.keyboard.press("Tab");
    await expect(unit(screen, /^Unfold the crew of 3$/)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(unit(screen, /^Fold the crew of 3$/)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(unit(screen, /^Product pages in dark/)).toBeFocused();
    await expect(lit(screen)).toHaveCount(3);
    await expect(screen.getByRole("tooltip")).toContainText("Team leadA dark theme for the whole shop");
    await page.keyboard.press("Enter");
    await expect(screen.getByRole("heading", { name: "Product pages in dark" })).toBeVisible();
  });
});

for (const theme of ["light", "dark"] as const)
  for (const width of [1288, 700, 440])
    test(`the scenes at ${width} px, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 820 });
      const shoot = (crew: readonly Unit[], scenes: Record<string, (screen: FrameLocator) => Promise<void>>): Promise<void> =>
        withCrew(page, crew, async ({ fake }, screen) => {
          fake.setTheme(theme);
          if (width < 1000) await screen.getByRole("button", { name: /^Waiting on you/ }).click();
          for (const [name, make] of Object.entries(scenes)) {
            await page.mouse.move(2, 2);
            await make(screen);
            if (!/^(summary|lit)/.test(name)) await page.mouse.move(2, 2);
            await settled(screen);
            await page.screenshot({ path: info.outputPath(`${name}-${width}-${theme}.png`) });

            expect(await overlaps(screen)).toEqual([]);
          }
        });
      const all = async (screen: FrameLocator): Promise<void> => {
        await screen.getByRole("button", { name: "Group Leader actions" }).click();
        await screen.getByRole("menuitem", { name: "Unfold all team leads" }).click();
      };
      const nothing = (): Promise<void> => Promise.resolve();
      const step = (name: string) => (screen: FrameLocator) => size(screen).getByRole("button", { name }).click();
      const rest = (name: RegExp) => async (screen: FrameLocator) => {
        await unit(screen, name).hover();
        await expect(screen.getByRole("tooltip")).toBeVisible();
      };
      await shoot(MAP, { folded: nothing, "summary-lead": rest(THEME), "summary-program": rest(/^Find the help pages/), unfolded: all, lit: rest(/^Product pages/) });
      await shoot(CROWD, {
        crowded: all,
        "crowded-small": async (screen) => {
          if ((await size(screen).count()) > 0) return;
          await screen.getByRole("button", { name: "Group Leader actions" }).click();
          await screen.getByRole("menuitem", { name: "Make the crew smaller" }).click();
        },
        "crowded-icons": step("Smaller"),
      });
      await shoot(SPECIALISTS, { specialist: all, "summary-specialist": rest(/^May a courier/) });
      await shoot(STATES, { states: nothing });
    });
