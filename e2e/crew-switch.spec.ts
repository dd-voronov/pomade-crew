// "How the crew runs", the switch between the crew's two ways of working in Crew's settings: the section in each of its
// states at both widths, and the switch itself over the built backends of both ways.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import type { SwitchLook } from "../src/engine/switchApi";
import { type CrewSettings, GOOD_CODE, NORA, withCrewSettings } from "./support/crewSettings";
import { withCrewWindow } from "./support/window";

test.use({ deviceScaleFactor: 2 });

const NONE = { tasks: 0, cards: 0 };
const mate = (name: string, onTurn = false) => ({ groupId: name, name, onTurn });
const MATES = [mate("Shop"), mate("School"), mate("Home")];
const TERMINALS: SwitchLook = {
  sessions: "terminals",
  holders: [],
  mates: MATES,
  stays: [{ groupId: "Shop", name: "Shop", tasks: 3, cards: 1 }, { groupId: "School", name: "School", tasks: 2, cards: 1 }],
  waits: NONE,
};
const HELD: SwitchLook = {
  ...TERMINALS,
  holders: [
    { groupId: "Shop", group: "Shop", key: "SHOP-9", title: "Shipping is counted once an order", why: "working" },
    { groupId: "School", group: "School", key: "QUIZ-4", title: "A sound for the last ten seconds", why: "landing" },
  ],
};
const OWN: SwitchLook = { sessions: "own", holders: [], mates: MATES, stays: [{ groupId: "Shop", name: "Shop", tasks: 2, cards: 1 }, { groupId: "School", name: "School", tasks: 1, cards: 0 }], waits: { tasks: 5, cards: 2 } };

const partOf = ({ settings }: Pick<CrewSettings, "settings">) => settings.getByRole("region", { name: "How the crew runs" });

/** The window as wide as gives the settings this width. */
async function givesWidth(page: Page, width: number): Promise<void> {
  const frame = page.locator('[data-testid^="tab-frame-"]');
  for (let turn = 0; turn < 4; turn += 1) {
    const box = await frame.boundingBox();
    if (Math.round(box?.width ?? 0) === width) return;
    const size = page.viewportSize() ?? { width: 0, height: 0 };
    await page.setViewportSize({ width: Math.round(size.width + width - (box?.width ?? 0)), height: 1500 });
  }
  expect(Math.round((await frame.boundingBox())?.width ?? 0)).toBe(width);
}

for (const [width, name] of [
  [1000, "wide"],
  [374, "374"],
] as const) {
  test(`the section in each of its states, ${name}`, async ({ page }, info) => {
    await withCrewSettings(
      page,
      async (window) => {
        const { way, settings } = window;
        const part = partOf(window);
        const terminals = part.getByRole("radio", { name: /^Pomade’s terminals/ });
        const own = part.getByRole("radio", { name: /^Crew’s own sessions/ });
        const shoot = async (state: string) => {
          await expect(settings.getByRole("group", { name: "Card width" })).toBeVisible();
          // The ring of the last press is not in the agreed pictures.
          await settings.locator("html").evaluate((root) => (root.ownerDocument.activeElement as HTMLElement | null)?.blur());
          await page.mouse.move(0, 0);
          await part.screenshot({ path: info.outputPath(`${state}-${name}.png`) });
          // Nothing is wider than its place.
          expect(await part.evaluate((box) => [...box.querySelectorAll("*")].filter((each) => each.scrollWidth > each.clientWidth + 1 && each.clientWidth > 0 && getComputedStyle(each).display !== "inline").length)).toBe(0);
        };
        await givesWidth(page, width);
        await expect(terminals).toBeChecked();
        await shoot("rest-terminals");

        way.look = HELD;
        await own.click();
        await expect(part).toContainText("Not now: 2 crewmates are at work");
        await expect(part.getByRole("button", { name: "Switch" })).toBeDisabled();
        await expect(part.getByRole("listitem")).toHaveText(["SHOP-9 · Shipping is counted once an orderShopWorking", "QUIZ-4 · A sound for the last ten secondsSchoolIts merge is landing"]);
        await shoot("held");
        // It follows the crew without a press.
        way.look = TERMINALS;
        await expect(part).toContainText("What happens");
        await expect(part.getByRole("listitem")).toHaveText(["Shop3 tasks, 1 card", "School2 tasks, 1 card"]);
        await shoot("before");
        way.look = { ...TERMINALS, mates: [mate("Shop"), mate("School"), mate("Home", true)] };
        await expect(part).toContainText("Home’s Group Leader is on a turn, which is cut off.");
        await shoot("before-turn");

        await part.getByRole("button", { name: "Switch" }).click();
        await expect(part.getByRole("status")).toHaveText("Switching… Crew is back in a few seconds.");
        await expect(own).toBeDisabled();
        await shoot("switching");
        expect(way.pressed).toEqual(["own"]);
        await way.starts(OWN);
        await expect(part.getByRole("status")).toContainText("The crew runs in Crew’s own sessions now");
        await expect(part.getByRole("status")).toContainText("It starts working once you sign in below.");
        await shoot("done-signed-out");
        const signIn = settings.getByRole("region", { name: "The crew’s sign-in" });
        await signIn.getByRole("button", { name: "Sign in" }).click();
        await expect(signIn.getByRole("button", { name: "Open the page" })).toBeVisible();
        window.goOn();
        await signIn.getByLabel("The code").fill(GOOD_CODE);
        await signIn.getByRole("button", { name: "Sign in" }).click();
        await expect(signIn.getByRole("button", { name: "Signing in…" })).toBeVisible();
        window.goOn();
        await expect(part.getByRole("status")).toContainText("Each Group Leader begins with your next message, in a clean conversation.");
        await shoot("done");
        await part.getByRole("button", { name: "Close" }).click();
        await expect(own).toBeChecked();
        await expect(own).toBeFocused();
        await shoot("rest-own");
        await terminals.click();
        await expect(part).toContainText("3 tasks and 1 card stay in Crew’s own sessions until you switch back:");
        await shoot("before-back");
        await part.getByRole("button", { name: "Cancel" }).click();
        await expect(own).toBeChecked();
        await expect(part.getByRole("button")).toHaveCount(0);
      },
      { look: TERMINALS },
    );
  });
}

test("a press that comes to nothing says why, and the settings stand still through a switch", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const { way, settings } = window;
      const part = partOf(window);
      await part.getByText("Crew’s own sessions").click();
      way.refuses = { ...TERMINALS, problem: "Pomade is still opening an agent for Crew. Try again in a moment." };
      await part.getByRole("button", { name: "Switch" }).click();
      await expect(part).toContainText("Pomade is still opening an agent for Crew.");
      // It passes, and the reason stays beside the button.
      await expect(part.getByRole("button", { name: "Switch" })).toBeEnabled();
      await expect(part.getByRole("alert")).toHaveText("Pomade is still opening an agent for Crew. Try again in a moment.");
      // Somebody began in the moment of the press.
      way.refuses = HELD;
      way.look = HELD;
      await part.getByRole("button", { name: "Switch" }).click();
      await expect(part).toContainText("Not now: 2 crewmates are at work");
      way.refuses = undefined;
      way.look = TERMINALS;
      // Crew was ended before it wrote anything, and started again as it was.
      await part.getByRole("button", { name: "Switch" }).click();
      await expect(part).toContainText("Switching…");
      await way.starts(TERMINALS);
      await expect(part.getByRole("alert")).toHaveText("Crew started again before it could switch. Try again.");
      await expect(part.getByRole("button", { name: "Switch" })).toBeEnabled();
      await expect(settings.getByRole("button", { name: "Runbooks" })).toHaveCount(0);
      await part.getByRole("button", { name: "Switch" }).click();
      const box = await part.boundingBox();
      await way.starts(OWN);
      await expect(settings.getByRole("button", { name: "Runbooks" })).toBeVisible();
      await expect(settings.getByRole("region", { name: "The crew’s sign-in" })).toBeVisible();
      expect((await part.boundingBox())?.x).toBe(box?.x);
      // Another page made the switch back: this one follows, and says nothing of it.
      await part.getByRole("button", { name: "Close" }).click();
      await way.starts(TERMINALS);
      await expect(part.getByRole("radio", { name: /^Pomade’s terminals/ })).toBeChecked();
      await expect(settings.getByRole("button", { name: "Runbooks" })).toHaveCount(0);
      await expect(part.getByRole("button")).toHaveCount(0);
    },
    { look: TERMINALS, who: NORA },
  );
});

test("the switch over the built backends, there and back: the open pages follow, words that were not sent stay, and no other tab is touched", async ({ page }, info) => {
  test.slow();
  await withCrewWindow(page, async (crew) => {
    // Nobody signs in here.
    await rm(join(crew.tmp, "app/engine"), { recursive: true, force: true });
    const file = join(crew.workspace, "Apps/pomade-crew/settings.json");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{\n  "crewmates": 3\n}\n');
    await crew.put(["--id", "mine", "--title", "Which shade?", "--body", "<p>The header.</p>", "--actions-json", '[{"id":"blue","label":"Blue","default":true},{"id":"red","label":"Red"}]']);
    await crew.panel.getByText("Which shade?").click();
    await expect.poll(() => crew.fake.appTabs.length).toBe(1);
    const cardTab = crew.fake.appTabs[0]?.tabId ?? "";
    const words = page.frameLocator(`[data-testid="tab-frame-${cardTab}"]`).getByRole("textbox").first();
    await words.fill("Rather a darker one");
    // A tab in another project.
    const { tabId } = crew.fake.openAppTab({ projectId: "bakery", route: "settings" });
    const settings = page.frameLocator(`[data-testid="tab-frame-${tabId}"]`);
    const part = partOf({ settings });
    const others = crew.fake.agentTabs.map((tab) => tab.tabId);
    for (const [to, text] of [
      ["Crew’s own sessions", '{\n  "crewmates": 3,\n  "sessions": "own"\n}\n'],
      ["Pomade’s terminals", '{\n  "crewmates": 3,\n  "sessions": "terminals"\n}\n'],
    ] as const) {
      crew.fake.focusAppTab(tabId);
      await part.getByRole("radio", { name: new RegExp(`^${to}`) }).click();
      await part.getByRole("button", { name: "Switch" }).click();
      await expect(part.getByRole("status")).toContainText("Switching…");
      // Crew ends by itself; this stands in for Pomade, which starts it again and tells every page.
      await crew.backendEnds();
      expect(readFileSync(file, "utf8")).toBe(text);
      await crew.startBackend();
      crew.fake.emitEvent("app.backend", { app: "pomade-crew", state: "started" });
      await expect(part.getByRole("radio", { name: new RegExp(`^${to}`) })).toBeChecked();
      await page.screenshot({ path: info.outputPath(`after-${to.startsWith("Crew") ? "own" : "terminals"}.png`) });
      crew.fake.focusAppTab(cardTab);
      await expect(words).toHaveValue("Rather a darker one");
      await expect(crew.panel.getByText("Which shade?")).toBeVisible();
      expect(crew.fake.agentTabs.map((tab) => tab.tabId)).toEqual(others);
      if (to.startsWith("Crew")) {
        crew.fake.focusAppTab(tabId);
        await part.getByRole("button", { name: "Close" }).click({ timeout: 20_000 });
      }
    }
  });
});
