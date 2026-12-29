// The settings of a crew that works in its own sessions.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, type Locator, test } from "@playwright/test";

import { APP_VERSION } from "../src/app";
import { GROUP_LEADER_MODEL_KEY, MODEL_TABLE_KEY } from "../src/tasks/models";
import { catalogEntry } from "../src/process/runbooks/catalog";
import { type CrewSettings, GOOD_CODE, NORA, REFUSAL, SIGN_IN_PAGE, withCrewSettings } from "./support/crewSettings";
import { aMoment } from "./support/pace";

const signIn = ({ settings }: CrewSettings) => settings.getByRole("region", { name: "The crew’s sign-in" });

test("the crew's sign-in stands in the place of the agents for crewmates, and says who is signed in", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      await expect(signIn(window)).toContainText("Signed in as nora@example.com");
      await expect(signIn(window)).toContainText("Claude Max");
      await expect(window.settings.getByRole("group", { name: "Card width" })).toBeVisible();
      await expect(window.settings.getByText("Agents for crewmates")).toHaveCount(0);
      expect(JSON.stringify(window.fake.state)).not.toContain(NORA.email);
    },
    { who: NORA },
  );
});

test("the Owner signs in: Claude's page, then the code it shows", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const section = signIn(window);
    await expect(section).toContainText("Not signed in");
    await expect(section).toContainText("The crew waits until you sign in.");
    await section.getByRole("button", { name: "Sign in" }).click();
    const opens = section.getByRole("button", { name: "Open the page" });
    await expect(opens).toBeDisabled();
    window.goOn();
    await opens.click();
    await expect.poll(() => window.fake.openedLinks).toMatchObject([{ url: SIGN_IN_PAGE }]);
    const code = section.getByLabel("The code");
    await expect(section.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await code.fill(` ${GOOD_CODE} `);
    await code.press("Enter");
    await expect(section.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    window.goOn();
    await expect(section).toContainText("Signed in as nora@example.com");
  });
});

test("a refused code stays with the reason until a new one is asked for, whose page then opens", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const section = signIn(window);
    await section.getByRole("button", { name: "Sign in" }).click();
    await expect(section.getByRole("button", { name: "Open the page" })).toBeVisible();
    window.goOn();
    await section.getByLabel("The code").fill("old-code");
    await section.getByRole("button", { name: "Sign in" }).click();
    await expect(section.getByRole("button", { name: "Signing in…" })).toBeVisible();
    await expect(section.getByLabel("The code")).toHaveValue("old-code");
    window.goOn();
    await expect(section.getByRole("alert")).toContainText(`Claude did not take this code. A code works once, for a few minutes.Claude Code says: ${REFUSAL}`);
    await expect(section.getByLabel("The code")).toHaveValue("old-code");
    expect(window.fake.openedLinks).toEqual([]);
    await section.getByRole("button", { name: "Get a new code" }).click();
    await expect(section.getByRole("alert")).toHaveCount(0);
    window.goOn();
    await expect.poll(() => window.fake.openedLinks).toMatchObject([{ url: SIGN_IN_PAGE }]);
    await expect(section.getByLabel("The code")).toHaveValue("");
    await section.getByRole("button", { name: "Cancel" }).click();
    await expect(section).toContainText("Not signed in");
    await expect(section.getByRole("alert")).toHaveCount(0);
  });
});

test("signing out asks first, says who stops, and tells when Claude Code did not do it", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const section = signIn(window);
      await expect(section).toContainText("Signed in as");
      window.claude.crewmates = 5;
      await section.getByRole("button", { name: "Sign out" }).click();
      await expect(section).toContainText("5 crewmates stop at once. Their work is kept.");
      await section.getByRole("button", { name: "Cancel" }).click();
      await expect(section).toContainText("Signed in as nora@example.com");
      window.claude.stuck = true;
      for (const words of ["Claude Code did not sign out. Try again.", "Not signed in"]) {
        await section.getByRole("button", { name: "Sign out" }).click();
        await aMoment(page);
        await section.getByRole("button", { name: "Sign out" }).click();
        await expect(section).toContainText(words);
        window.claude.stuck = false;
        await aMoment(page);
      }
    },
    { who: NORA },
  );
});

test("a sign-in Claude no longer takes and a limit that is used up are said", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const section = signIn(window);
      await expect(section).toContainText("Claude Max");
      window.account.heard({ kind: "reading", about: "five_hour", refused: true, whole: {} });
      await expect(section).toContainText("The 5-hour limit is used up");
      window.account.heard({ kind: "cut-off", about: "signed_out", refused: true, whole: {} });
      await expect(section).toContainText("Sign in again");
      await expect(section).toContainText("Claude no longer takes the sign-in of nora@example.com.");
      await expect(section.getByRole("button", { name: "Sign in" })).toBeEnabled();
    },
    { who: NORA },
  );
});

test("when Claude Code does not say who is signed in, the page says so and asks again at a press", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const section = signIn(window);
      await expect(section).toContainText("Signed in as");
      window.claude.silent = true;
      window.claude.who = undefined;
      await section.getByRole("button", { name: "Sign out" }).click();
      await aMoment(page);
      await section.getByRole("button", { name: "Sign out" }).click();
      await expect(section).toContainText("Nobody can tell who is signed in");
      await expect(section).toContainText("Claude Code did not say who is signed in.");
      window.claude.silent = false;
      await section.getByRole("button", { name: "Try again" }).click();
      await expect(section).toContainText("Not signed in");
    },
    { who: NORA },
  );
});

test("the Group Leaders have a row of their own beside the levels, which follows Hard until it is set", async ({ page }) => {
  await withCrewSettings(
    page,
    async ({ fake, settings }) => {
      const models = settings.getByRole("region", { name: "Models" });
      const mate = models.getByRole("group", { name: "Group Leader" });
      await expect(models.getByRole("group")).toHaveCount(5);
      await expect(mate).toContainText("Talks with you and leads the crew");
      await expect(models).toContainText("The Group Leader says how hard a task is. If it does not, a change is Normal, a plan, research or a review is Hard, and a quick look or a chore is Simple.");
      await expect(models.getByRole("group", { name: "Normal" })).toContainText("Building and fixing");
      await expect(models.getByRole("group", { name: "Hard" })).toContainText("Plans, research, reviews");
      await expect(mate.getByLabel("Model for Group Leader")).toHaveValue("fable");
      await expect(mate).toContainText("38% left");
      await expect(models).not.toContainText(" on claude");
      await models.getByLabel("Model for Hard").selectOption("opus");
      await expect(mate.getByLabel("Model for Group Leader")).toHaveValue("opus");
      await mate.getByLabel("Model for Group Leader").selectOption("sonnet");
      await mate.getByLabel("Reasoning for Group Leader").selectOption("high");
      await expect.poll(() => fake.state[GROUP_LEADER_MODEL_KEY]).toEqual({ model: "sonnet", effort: "high" });
      expect(fake.state[MODEL_TABLE_KEY]).toMatchObject({ high: [{ model: "opus" }] });
      await expect(models.getByLabel("Model for Hard")).toHaveValue("opus");
    },
    { who: NORA },
  );
});

test("without a login nothing starts, and the models can still be chosen", async ({ page }) => {
  await withCrewSettings(page, async ({ settings }) => {
    const row = settings.getByRole("group", { name: "Group Leader" });
    await expect(row).toContainText("No start");
    await expect(row).toContainText("not signed in");
    await expect(row.getByLabel("Model for Group Leader")).toBeEnabled();
  });
});

const GENERAL = "Your general instructions";
const AWAKE = "Keep the Mac awake while the crew works";
const settingsFile = ({ workspace }: CrewSettings): string => join(workspace, "Apps/pomade-crew/settings.json");
const writeSettings = (window: CrewSettings, text: string): void => {
  mkdirSync(dirname(settingsFile(window)), { recursive: true });
  writeFileSync(settingsFile(window), text);
};

/** The strip and the panel beside the tab. */
const AROUND = 284;
for (const [size, width, height] of [["wide", 1100, 900], ["narrow", AROUND + 374, 900]] as const)
  test(`one switch says whether the crew reads the general instructions, ${size}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await withCrewSettings(
      page,
      async (window) => {
        const { settings } = window;
        const row = settings.getByRole("region", { name: "What the crew reads" });
        const general = row.getByRole("switch", { name: GENERAL });
        await expect(general).toBeChecked();
        await row.scrollIntoViewIfNeeded();
        await aMoment(page);
        await page.screenshot({ path: info.outputPath(`on-${size}.png`) });
        writeSettings(window, '{ "sessions": "own",  "crewmates": 2 }\n');
        await general.click();
        await expect(general).not.toBeChecked();
        expect(readFileSync(settingsFile(window), "utf8")).toBe('{ "sessions": "own",  "crewmates": 2,\n  "generalInstructions": false }\n');
        await aMoment(page);
        await page.screenshot({ path: info.outputPath(`off-${size}.png`) });
        const out = await row.evaluate((box) => [...box.querySelectorAll("*")].filter((each) => each.getBoundingClientRect().right > box.getBoundingClientRect().right + 0.5 || each.scrollWidth > each.clientWidth + 1).map(({ textContent }) => textContent));
        expect(out).toEqual([]);

        writeSettings(window, "{ half a file");
        await expect(general).not.toBeChecked();
        await general.click();
        await expect(row.getByRole("alert")).toContainText("It was not turned on: Apps/pomade-crew/settings.json was left as it is");
        expect(readFileSync(settingsFile(window), "utf8")).toBe("{ half a file");
        await aMoment(page);
        await page.screenshot({ path: info.outputPath(`refused-${size}.png`) });
      },
      { who: NORA },
    );
  });

for (const [size, width, height] of [["wide", 1100, 900], ["narrow", AROUND + 374, 900]] as const)
  test(`one switch says whether the Mac is kept awake, ${size}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await withCrewSettings(
      page,
      async (window) => {
        const row = window.settings.getByRole("region", { name: "Your Mac" });
        const awake = row.getByRole("switch", { name: AWAKE });
        await expect(awake).toBeChecked();
        await expect(awake).toHaveAccessibleDescription(/Off, the Mac may fall asleep in the middle of a task\. The work goes on when it wakes\./);
        await row.scrollIntoViewIfNeeded();
        await aMoment(page);
        await page.screenshot({ path: info.outputPath(`awake-on-${size}.png`) });
        await awake.click();
        await expect(awake).not.toBeChecked();
        expect(JSON.parse(readFileSync(settingsFile(window), "utf8"))).toMatchObject({ keepAwake: false });
        await expect(window.settings.getByRole("switch", { name: GENERAL })).toBeChecked();
        await aMoment(page);
        await page.screenshot({ path: info.outputPath(`awake-off-${size}.png`) });
      },
      { who: NORA },
    );
  });

for (const [size, width] of [["wide", 1100], ["narrow", AROUND + 374]] as const)
  test(`the crew in Pomade's terminals has no switch of the crew's own sessions, ${size}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1200 });
    await withCrewSettings(
      page,
      async ({ settings }) => {
        await expect(settings.getByRole("group", { name: "Card width" })).toBeVisible();
        for (const name of [GENERAL, AWAKE, ...LIMITS]) await expect(settings.getByText(name)).toHaveCount(0);
        await settings.getByRole("group", { name: "Card width" }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: info.outputPath(`terminals-${size}.png`) });
      },
      { look: { sessions: "terminals" } },
    );
  });

const LIMITS = ["Agents at work at once", "Cost of a crewmate’s task", "Cost of a team lead’s task", "Sum up a long conversation"] as const;
const limitsIn = ({ settings }: CrewSettings) => settings.getByRole("region", { name: "Limits" });
const placesIn = (window: CrewSettings) => limitsIn(window).getByRole("spinbutton", { name: LIMITS[0] });
/** Nothing is there until the first change is written. */
const saved = (window: CrewSettings) => (existsSync(settingsFile(window)) ? JSON.parse(readFileSync(settingsFile(window), "utf8")) : {}) as Record<string, unknown>;

test("the limits stand at Crew's own values, and each is changed in its row", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const limits = limitsIn(window);
      const places = placesIn(window);
      const [cost, leadCost, summary] = LIMITS.slice(1).map((name) => limits.getByRole("combobox", { name })) as [Locator, Locator, Locator];
      await expect(places).toHaveValue("4");
      await expect(cost.getByRole("option", { selected: true })).toHaveText("$50");
      await expect(leadCost.getByRole("option", { selected: true })).toHaveText("$50");
      await expect(summary.getByRole("option")).toHaveText(["Automatic, at 300,000 tokens", "At 400,000 tokens", "At 500,000 tokens", "At each model’s own limit"]);
      await expect(summary).toHaveValue("automatic");
      await places.fill("6");
      await places.press("Enter");
      await cost.selectOption({ label: "No limit" });
      await leadCost.selectOption({ label: "$200" });
      await summary.selectOption({ label: "At 400,000 tokens" });
      await expect.poll(() => saved(window)).toMatchObject({ crewmates: 6, taskCostLimit: "none", leadCostLimit: 200, summaryPoint: 400_000 });
      await expect(cost).toHaveValue("none");
      await expect(limits.getByLabel("Own amount in dollars")).toHaveCount(0);
      await leadCost.selectOption({ label: "Own amount" });
      await limits.getByLabel("Own amount in dollars").fill("320");
      await limits.getByLabel("Own amount in dollars").blur();
      await expect.poll(() => saved(window)).toMatchObject({ taskCostLimit: "none", leadCostLimit: 320 });
    },
    { who: NORA },
  );
});

test("a limit set by hand or by a Group Leader that the lists do not offer is shown as it is", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const limits = limitsIn(window);
      await expect(limits).toBeVisible();
      writeSettings(window, '{ "crewmates": 1500, "taskCostLimit": 12.5, "summaryPoint": 150000 }');
      window.fake.emitEvent("app.backend", { app: "pomade-crew", state: "started" });
      const places = placesIn(window);
      await expect(places).toHaveValue("1500");
      await expect(limits.getByRole("button", { name: "One more" })).toBeDisabled();
      await places.press("Enter");
      await places.fill("1500");
      await places.press("Tab");
      await expect(limits.getByRole("alert")).toHaveCount(0);
      expect(saved(window)).toMatchObject({ crewmates: 1500 });
      await expect(limits.getByLabel(LIMITS[1]).getByRole("option", { selected: true })).toHaveText("Own amount");
      await expect(limits.getByLabel("Own amount in dollars")).toHaveValue("12.50");
      await expect(limits.getByLabel(LIMITS[3]).getByRole("option", { selected: true })).toHaveText("At 150,000 tokens");
    },
    { who: NORA },
  );
});

for (const [size, width] of [["wide", 1100], ["narrow", AROUND + 374]] as const)
  for (const theme of ["light", "dark"] as const)
    test(`an amount of one's own has a dollar sign nobody can delete, and what is no amount changes nothing, ${size}, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await withCrewSettings(
        page,
        async (window) => {
          window.fake.setTheme(theme);
          const limits = limitsIn(window);
          const cost = limits.getByLabel(LIMITS[1]);
          const amount = limits.getByLabel("Own amount in dollars");
          const shot = async (name: string) => {
            await limits.scrollIntoViewIfNeeded();
            await aMoment(page);
            await page.screenshot({ path: info.outputPath(`limits-${name}-${size}-${theme}.png`) });
          };
          await expect(cost).toHaveValue("50");
          await shot("list");
          await cost.selectOption({ label: "Own amount" });
          await expect(amount).toBeFocused();
          await expect(amount).toHaveValue("50");
          await amount.press("ControlOrMeta+a");
          await amount.press("Backspace");
          await amount.press("Backspace");
          await expect(amount.locator("..")).toHaveText("$");
          await amount.press("Enter");
          await expect(cost).toHaveValue("50");
          await expect(amount).toHaveCount(0);
          for (const wrong of ["0", "ten", "-5", "12.345"]) {
            await cost.selectOption({ label: "Own amount" });
            await amount.fill(wrong);
            // Two presses of a key in a moment are one for Crew.
            await aMoment(page);
            await amount.press("Enter");
            await expect(limits.getByRole("alert")).toHaveText("This is no amount in dollars, such as 75 or 12.50. $50 still holds.");
            await expect(amount).toHaveValue(wrong);
          }
          await shot("wrong");
          expect(existsSync(settingsFile(window))).toBe(false);
          await amount.fill("12.5");
          await expect(limits.getByRole("alert")).toHaveCount(0);
          await amount.blur();
          await expect(amount).toHaveValue("12.50");
          await expect.poll(() => saved(window)).toEqual({ taskCostLimit: 12.5 });
          await shot("own");
          await amount.fill("");
          await amount.press("Tab");
          await expect(amount).toHaveValue("12.50");
          expect(saved(window)).toEqual({ taskCostLimit: 12.5 });
          await amount.fill("100");
          await aMoment(page);
          await amount.press("Enter");
          await expect(cost).toHaveValue("100");
          await expect(amount).toHaveCount(0);
        },
        { who: NORA },
      );
    });

for (const [size, width] of [["wide", 1100], ["narrow", AROUND + 374]] as const)
  for (const theme of ["light", "dark"] as const)
    test(`the number of agents at once is typed, stepped by its buttons and by the arrow keys, ${size}, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await withCrewSettings(
        page,
        async (window) => {
          window.fake.setTheme(theme);
          const limits = limitsIn(window);
          const places = placesIn(window);
          const [less, more] = [limits.getByRole("button", { name: "One less" }), limits.getByRole("button", { name: "One more" })];
          const shot = async (name: string) => {
            await limits.scrollIntoViewIfNeeded();
            await aMoment(page);
            await page.screenshot({ path: info.outputPath(`places-${name}-${size}-${theme}.png`) });
          };
          await expect(places).toHaveValue("4");
          await expect(places).toHaveAttribute("aria-valuenow", "4");
          await shot("one-digit");
          const wide = (await places.boundingBox())?.width;

          await more.click();
          await expect(places).toHaveValue("5");
          await expect.poll(() => saved(window)).toEqual({ crewmates: 5 });
          await expect(places).toBeFocused();
          await places.press("ArrowUp");
          await expect.poll(() => saved(window)).toEqual({ crewmates: 6 });
          await places.press("ArrowDown");
          await less.click();
          await expect.poll(() => saved(window)).toEqual({ crewmates: 4 });

          for (const wrong of ["0", "ten", "-5", "1.5", "1000"]) {
            await places.fill(wrong);
            await places.press("Enter");
            await expect(limits.getByRole("alert")).toHaveText("This is no whole number from 1 to 999. 4 still hold.");
            await expect(places).toHaveValue(wrong);
            await expect(places).toHaveAttribute("aria-invalid", "true");
          }
          await shot("wrong");
          await places.press("Escape");
          await expect(limits.getByRole("alert")).toHaveCount(0);
          await expect(places).toHaveValue("4");
          expect(saved(window)).toEqual({ crewmates: 4 });

          await places.fill("998");
          await more.click();
          await expect.poll(() => saved(window)).toEqual({ crewmates: 999 });
          await expect(more).toBeDisabled();
          await places.fill("4");
          await places.press("Tab");
          await expect.poll(() => saved(window)).toEqual({ crewmates: 4 });

          await places.fill("12");
          expect(saved(window)).toEqual({ crewmates: 4 });
          await places.press("Tab");
          await expect.poll(() => saved(window)).toEqual({ crewmates: 12 });
          await expect(places).toHaveValue("12");
          await shot("two-digits");
          expect((await places.boundingBox())?.width).toBe(wide);

          await places.fill("2");
          await less.click();
          await expect.poll(() => saved(window)).toEqual({ crewmates: 1 });
          await expect(less).toBeDisabled();
          await places.press("ArrowDown");
          await expect(places).toHaveValue("1");
          await shot("least");
          expect(saved(window)).toEqual({ crewmates: 1 });
        },
        { who: NORA },
      );
    });

test("quick presses on the number of agents lose no step, and the last one is what is saved", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const places = placesIn(window);
      const more = limitsIn(window).getByRole("button", { name: "One more" });
      await expect(places).toHaveValue("4");
      writeSettings(window, '{ "crewmates": 4 }');
      // The first is saved slower than those after it.
      window.limitsTake.push(600, 100);
      await more.click({ clickCount: 6 });
      await expect(places).toHaveValue("10");
      for (let press = 0; press < 3; press += 1) await places.press("ArrowUp");
      await expect(places).toHaveValue("13");
      await expect.poll(() => saved(window)).toEqual({ crewmates: 13 });
      await aMoment(page, 1000);
      expect(saved(window)).toEqual({ crewmates: 13 });
      await expect(places).toHaveValue("13");

      // A change from elsewhere shows by itself.
      writeSettings(window, '{ "crewmates": 3 }');
      window.fake.emitEvent("pomade-crew:limits.changed", {});
      await expect(places).toHaveValue("3");
    },
    { who: NORA },
  );
});

test("a limit that could not be saved stays as it was, and its row says why", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const limits = limitsIn(window);
      await expect(limits).toBeVisible();
      writeSettings(window, "{ half a file");
      await placesIn(window).fill("6");
      await placesIn(window).press("Enter");
      await expect(limits.getByRole("alert")).toContainText("It was not changed: Apps/pomade-crew/settings.json was left as it is");
      await expect(limits.getByLabel(LIMITS[0])).toHaveValue("4");
      expect(readFileSync(settingsFile(window), "utf8")).toBe("{ half a file");
    },
    { who: NORA },
  );
});

const openRunbooks = async ({ settings }: CrewSettings) => {
  await settings.getByRole("button", { name: "Runbooks" }).click();
};

test("the page of runbooks turns one for all groups, and follows a Group Leader that turns one", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const { settings, engine } = window;
    await openRunbooks(window);
    const builtIn = settings.getByRole("region", { name: "Built in" });
    await expect(builtIn).toContainText("8 of 12 on");
    await builtIn.getByRole("switch", { name: "Heartbeat" }).click();
    await expect(builtIn.getByRole("switch", { name: "Heartbeat" })).toBeChecked();
    await expect(builtIn).toContainText("9 of 12 on");
    engine.set("testing", false);
    await expect(builtIn.getByRole("switch", { name: "Testing rules" })).not.toBeChecked();
  });
});

test("a runbook that is not in Crew yet stays off and says why; one with a text shows it", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const { settings, fake } = window;
    await openRunbooks(window);
    const notYet = settings.getByRole("region", { name: "Not in Crew yet" });
    const batches = notYet.getByRole("switch", { name: "Batched pull requests" });
    await expect(notYet.getByRole("switch")).toHaveCount(6);
    await expect(notYet.getByRole("button", { name: /^View / })).toHaveCount(2);
    await batches.hover();
    await expect(settings.getByRole("tooltip")).toHaveText("Left for a later version.");
    await batches.dispatchEvent("click");
    await expect(batches).not.toBeChecked();
    await expect(batches).toHaveAccessibleDescription("Left for a later version.");
    await settings.getByRole("button", { name: "View Testing rules" }).click();
    await expect.poll(() => fake.openedTabs).toMatchObject([{ path: "Apps/pomade-crew/engine/.pomade/runbooks/testing/Testing rules.md" }]);
  });
});

test("the Owner's own runbooks have switches too, and one that cannot be read says why", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const { settings, engine, fake } = window;
    engine.own.push({ id: "phone", name: "Testing on a phone", description: "Tests on a phone as well.", source: "personal" }, { id: "unreadable:x", name: "broken", description: "", source: "personal", error: "Check runbook.json: its fields could not be read." });
    await openRunbooks(window);
    const yours = settings.getByRole("region", { name: "Yours" });
    await expect(yours).toContainText("1 of 2 on");
    await yours.getByRole("switch", { name: "Testing on a phone" }).click();
    await expect(yours).toContainText("0 of 2 on");
    await expect(yours).toContainText("Check runbook.json: its fields could not be read.");
    await expect(yours).not.toContainText("appear here");
    await settings.getByRole("region", { name: "Make your own" }).getByRole("button", { name: "Open folder" }).click();
    await expect.poll(() => fake.reveals).toMatchObject([{ path: "Agents/Crew-agent/runbooks" }]);
  });
});

test("the runbooks wait for the crew to start, and a switch that did not turn says why", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const { settings, engine } = window;
    engine.runs = false;
    await openRunbooks(window);
    await expect(settings.getByText("The runbooks show here once the crew has started.")).toBeVisible();
    engine.runs = true;
    await expect(settings.getByRole("region", { name: "Yours" })).toContainText("Runbooks you add or make with the Group Leader appear here.");
    engine.runs = false;
    await settings.getByRole("switch", { name: "Heartbeat" }).click();
    await expect(settings.getByRole("alert")).toContainText("Heartbeat was not turned on: No group's engine runs now.");
  });
});

for (const [size, width] of [["wide", 1200], ["narrow", AROUND + 374]] as const)
  test(`the page of runbooks says how to make one's own, ${size}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await withCrewSettings(page, async (window) => {
      const { settings } = window;
      await openRunbooks(window);
      const own = settings.getByRole("region", { name: "Make your own" });
      await expect(own).toContainText("Your runbooks folder");
      const examples = own.getByRole("listitem");
      await expect(examples).toHaveCount(4);
      // Each names a runbook that Crew has.
      for (const [at, id] of ["sequences", "testing", "naming", "testing"].entries()) await expect(examples.nth(at)).toContainText(catalogEntry(id)?.name ?? "no such runbook");
      await examples.last().scrollIntoViewIfNeeded();
      await aMoment(page);
      await page.screenshot({ path: info.outputPath(`own-runbooks-${size}.png`) });
      const out = await own.evaluate((box) => [...box.querySelectorAll("*")].filter((each) => each.getBoundingClientRect().right > box.getBoundingClientRect().right + 0.5 || each.scrollWidth > each.clientWidth + 1).map(({ textContent }) => textContent));
      expect(out).toEqual([]);
    });
  });

for (const sessions of ["own", "terminals"] as const)
  test(`the settings show Crew's version in the row of their title, ${sessions}`, async ({ page }) => {
    await page.setViewportSize({ width: AROUND + 374, height: 900 });
    await withCrewSettings(
      page,
      async ({ settings }) => {
        const version = settings.getByText(`v${APP_VERSION}`, { exact: true });
        await expect(version).toBeVisible();
        const [title, at] = [await settings.getByRole("heading", { name: "Crew settings" }).boundingBox(), await version.boundingBox()];
        expect(at?.y ?? 0).toBeGreaterThan(title?.y ?? 0);
        expect((at?.y ?? 0) + (at?.height ?? 0)).toBeLessThan((title?.y ?? 0) + (title?.height ?? 0));
      },
      { who: NORA, look: { sessions } },
    );
  });
