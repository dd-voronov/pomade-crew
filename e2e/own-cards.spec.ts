// Cards of the crew's own sessions, on the screens of every other card.

import { expect, test } from "@playwright/test";

import { answerFee, ENDED, FEE, FEE_CHANGED, MISSED_MESSAGES, PLAN, SAID, STUCK } from "../src/backend/engine/engineCards.fixture";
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

test("what the Owner picks in a note goes to the engine with its button", async ({ page }) => {
  const note = { ...PLAN, id: FEE.id, taskId: String(FEE.taskId), author: "crewmate" as const, body: '<p>Three tasks.</p><fieldset><legend>Which first?</legend><label><input type="radio" name="first" value="fee"> The fee</label><label><input type="radio" name="first" value="quiz"> The quiz</label></fieldset>' };
  await withOwnCrew(
    page,
    async ({ engine, panel, tab }) => {
      await panel.getByText(String(PLAN.title)).click();
      await tab.frameLocator("article iframe").getByRole("radio", { name: "The fee" }).check();
      await tab.getByRole("button", { name: "Got it" }).click();
      await expect.poll(() => engine.asked.filter(([request]) => request === "inf:cards:note-done").map(([, id, , value]) => [id, value])).toEqual([[FEE.id, { answers: [{ name: "first", values: ["fee"], labels: ["The fee"], changed: true }] }]]);
    },
    (engine) => {
      engine.open = [note];
    },
  );
});

test("a button that opens nothing in Crew sends its answer, says so, and the card stays", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ engine, panel, tab }) => {
      engine.answers["inf:cards:act"] = () => ({});
      await panel.getByText(String(FEE.title)).click();
      const field = tab.getByRole("textbox", { name: "Anything to add?" });
      await field.fill("or ask Shop");
      await tab.getByRole("button", { name: "Sign in to GitHub" }).click();
      await expect(tab.getByText("Crew can’t open anything from this button. Your choice was sent to the agent, and the card stays here until it replies.")).toBeVisible();
      await expect(field).toHaveValue("");
      await expect(tab.getByRole("button", { name: "Sign in to GitHub" })).toBeEnabled();
      expect(engine.asked.filter(([request]) => request === "inf:cards:act")).toHaveLength(1);
    },
    (engine) => {
      engine.open = [{ ...FEE, actions: [{ id: "sign-in", label: "Sign in to GitHub", effect: { kind: "open", target: "projects", signIn: "github.com" } }] }];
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

/** What the window has around a tab. */
const AROUND = 284;
for (const [size, width] of [["wide", 1100], ["narrow", AROUND + 374]] as const)
  test(`times with AM and PM keep to one line in the list and on a card, ${size}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const today = new Date().setHours(0, 0, 0, 0);
    // The longest a time gets, and in no list of today later than now.
    const late = today - 13 * 3_600_000 + 56 * 60_000;
    await page.clock.setFixedTime(late + 30 * 60_000);
    await withOwnCrew(
      page,
      async ({ panel, tab, page }) => {
        const row = panel.getByRole("region", { name: "Cards" }).getByRole("listitem").filter({ hasText: String(FEE.title) });
        await expect(row).toContainText("11:56\u00a0AM");
        await row.click();
        await expect(tab.getByRole("status").first()).toContainText("Changed at 11:56\u00a0AM.");
        const said = tab.getByRole("log", { name: "Conversation" }).locator("time").first();
        await expect(said).toHaveText("11:56\u00a0AM");
        const lines = await panel.getByText("11:56\u00a0AM").evaluateAll((all) => all.map((each) => each.getClientRects().length));
        expect(lines.every((count) => count === 1)).toBe(true);
        const whole = await row.evaluate((each) => each.scrollWidth <= each.clientWidth);
        expect(whole).toBe(true);
        await page.screenshot({ path: info.outputPath(`times-${size}.png`) });
      },
      (engine) => {
        const at = { createdAt: late };
        engine.open = [STUCK, FEE_CHANGED, PLAN].map((card) => ({ ...card, ...at, ...(card.changes ? { changes: { ...card.changes, at: late } } : {}) }) as typeof card);
        engine.threads = { [FEE.id]: SAID.map((message) => ({ ...message, at: late })) };
      },
    );
  });

test("one card holds every message the Group Leader may have missed; the ticked ones are asked again", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async ({ engine, screen, page }) => {
      const place = await screen();
      await place.getByText("Your Group Leader may have missed 3 messages").click();
      const body = place.frameLocator("iframe");
      const rows = body.getByRole("checkbox");
      await expect(rows).toHaveCount(3);
      await expect(body.locator("label").first()).toContainText("Sep 21, 9:12 AM");
      await page.screenshot({ path: info.outputPath("missed-wide.png") });
      for (const row of await rows.all()) await row.uncheck();
      await expect(place.getByRole("button", { name: "Leave it" })).toBeEnabled();
      await page.screenshot({ path: info.outputPath("missed-none.png") });
      await rows.nth(0).check();
      await rows.nth(2).check();
      await place.getByRole("button", { name: "Ask again" }).click();
      const presses = () => engine.asked.filter(([request]) => request === "inf:cards:act");
      await expect.poll(presses).toHaveLength(1);
      expect(presses()[0]?.slice(1, 5)).toMatchObject([MISSED_MESSAGES.id, "ask-again", "chrome", { answers: [{ name: "messages", values: ["a1c0ffee", "c3c0ffee"] }] }]);
    },
    (engine) => {
      engine.open = [MISSED_MESSAGES];
    },
  );
});

test("the messages of that card keep to a narrow tab", async ({ page }, info) => {
  await page.setViewportSize({ width: AROUND + 374, height: 900 });
  await withOwnCrew(
    page,
    async ({ panel, tab, page }) => {
      await panel.getByText(MISSED_MESSAGES.title).click();
      const body = tab.frameLocator("iframe");
      await expect(body.getByRole("checkbox")).toHaveCount(3);
      expect(await body.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath("missed-narrow.png") });
    },
    (engine) => {
      // Under a task it stands in the project's panel too, whose cards open in a tab.
      engine.open = [{ ...MISSED_MESSAGES, taskId: "9f2c1a7b" }];
    },
  );
});
