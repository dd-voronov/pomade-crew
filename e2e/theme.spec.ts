// Pomade's theme on Crew's pages and in the frame of a card's body.

import { expect, type Locator, test } from "@playwright/test";

import { withOwnCrew } from "./support/ownCrew";
import { ESPRESSO, NEON } from "./support/themes";
import { ORDER, withCrewWindow } from "./support/window";

const NEON_RAISED = "rgb(26, 16, 41)";
const ESPRESSO_RAISED = "rgb(39, 31, 26)";
const CLEAR = "rgba(0, 0, 0, 0)";
/** Diamond dark's, from the kit. */
const DARK_RAISED = "rgb(30, 35, 40)";

const token = (root: Locator, name: string): Promise<string> => root.evaluate((html, name) => getComputedStyle(html).getPropertyValue(name), name);

test("a card changes with the theme, from one dark theme to another too, and keeps what was typed in it", async ({ page }) => {
  await withCrewWindow(page, async ({ fake, panel, tab, put }) => {
    fake.setTheme(NEON);
    await put(ORDER);
    await panel.getByText("What goes into the January order?").click();
    await expect.poll(() => fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
    const body = tab().frameLocator("iframe");
    const root = body.locator("html");
    const page = tab().locator("body");
    // The first drawing has the theme already.
    await expect(root).toHaveAttribute("data-crew-theme", /neon|#1a1029/);
    await expect(page).toHaveCSS("background-color", NEON_RAISED);
    const option = body.locator("label", { hasText: "Something else" }).first();
    await option.click();
    const field = body.locator(".crew-write-in:visible");
    await field.fill("Sunny Fields");
    await expect(field).toHaveCSS("background-color", NEON_RAISED);
    await root.evaluate((html) => void (html.dataset.sameDocument = ""));

    fake.setTheme(ESPRESSO);
    await expect(page).toHaveCSS("background-color", ESPRESSO_RAISED);
    await expect(field).toHaveCSS("background-color", ESPRESSO_RAISED);
    await expect(option.locator("input")).toHaveCSS("border-top-color", "rgb(221, 138, 92)");
    // Nothing of the theme before is left: this one names no line colour.
    expect(await token(root, "--border")).toBe(await token(tab().locator("html"), "--border"));

    fake.setTheme("dark");
    await expect(field).toHaveCSS("background-color", DARK_RAISED);
    fake.setTheme("light");
    await expect(root).toHaveAttribute("data-theme", "light");
    await expect(field).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(root).toHaveCSS("color-scheme", "light");

    await expect(field).toHaveValue("Sunny Fields");
    await expect(root).toHaveAttribute("data-same-document", "");
  });
});

test("a colour that is more than a colour sets nothing else in a card", async ({ page }) => {
  await withCrewWindow(page, async ({ fake, panel, tab, put }) => {
    const odd = { "--syntax-type": "red; --panel-raised: #ff0000", "--syntax-function": `red"><b id="broken">` };
    fake.setTheme({ ...NEON, tokens: { ...NEON.tokens, ...odd } });
    await put(ORDER);
    await panel.getByText("What goes into the January order?").click();
    await expect.poll(() => fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
    const body = tab().frameLocator("iframe");
    await expect(body.getByText("Which supplier?")).toBeVisible();
    await expect.poll(() => token(body.locator("html"), "--panel-raised")).toBe("#1a1029");
    await expect(body.locator("#broken")).toHaveCount(0);
  });
});

test("the side panel paints no ground of its own; a tab and the Group Leader's screen do", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ fake, panel, tab, screen }) => {
      fake.setTheme(NEON);
      const heading = panel.getByRole("region", { name: "Cards" });
      await expect(heading).toBeVisible();
      /** Every ground from the element up to the page. */
      const grounds = () =>
        heading.evaluate((element) => {
          const found = [];
          for (let each: Element | null = element; each; each = each.parentElement) found.push(getComputedStyle(each).backgroundColor);
          return [...new Set(found)];
        });
      expect(await grounds()).toEqual([CLEAR]);
      await expect(panel.locator("html")).toHaveCSS("color-scheme", "dark");

      await panel.getByRole("button", { name: "Crew settings" }).click();
      await expect(tab.locator("html")).toHaveAttribute("data-surface", "tab");
      await expect(tab.locator("body")).toHaveCSS("background-color", NEON_RAISED);
      await expect((await screen()).locator("body")).toHaveCSS("background-color", NEON_RAISED);
    },
    () => {},
  );
});
