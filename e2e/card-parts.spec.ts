// What a card of the crew's own sessions has for a person beside its text and its buttons, in the Group Leader's popup and in a
// narrow tab, light and dark.

import { expect, type FrameLocator, type Locator, test } from "@playwright/test";

import type { EngineCard } from "../src/backend/engine/cardShapes";
import { type CritiqueState, planCard } from "../src/cards/planCard.fixture";
import { type OwnCrew, withOwnCrew } from "./support/ownCrew";
import { aMoment } from "./support/pace";

/** What the window has around a tab. */
const AROUND = 284;
const LOOKS = (["light", "dark"] as const).flatMap((theme) => (["wide", "narrow"] as const).map((size) => ({ theme, size })));
const PLAN_TITLE = planCard().title;

const option = (name: string, value: string, words: string, more = ""): string => `<label><input type="radio" name="${name}" value="${value}"${more}> ${words}</label>`;
const ASKED = "Buyers write to us that they can’t find where to type their discount code. Look at how checkout does it now and make it easy to find. But don’t slow down the people who have no code.\n\nIf there is more than one good way, show me them first.";
/** A decision with one question that needs an answer, two with a default, and one in a fold. */
const CODES = {
  id: "card-9f2c1a7b-codes",
  taskId: "9f2c1a7b",
  author: "crewmate",
  priority: 50,
  title: "Where does a discount code go at checkout?",
  meta: "SHOP-9 Shipping",
  model: "Claude Opus 5.6",
  modelEffort: "medium",
  asked: { at: 1_789_990_000_000, text: ASKED, kind: "replied", card: "What do buyers write to us?" },
  status: "ready",
  body: `<p>The code goes in on the payment page today, under the card number. Of the last 60 questions to support, 41 asked where it is.</p>
<fieldset><legend>Where does the code go?</legend>
${option("place", "basket", "In the basket, above the total", " required data-inf-recommended")}
${option("place", "pay", "On the payment page, under the card number", " required data-inf-current")}
${option("place", "", "Something else", " required data-inf-write-in")}</fieldset>
<fieldset><legend>What does a wrong code do?</legend>
${option("wrong", "why", "It says why: unknown, too late or used up", " data-inf-recommended")}
${option("wrong", "no", "It says only that the code does not work")}
${option("wrong", "best", "It offers the best code that does work")}</fieldset>
<details><summary>Rare cases</summary><fieldset><legend>Do two codes add up?</legend>
${option("two", "one", "No, the better one counts", " data-inf-recommended")}
${option("two", "both", "Yes, both count")}</fieldset></details>`,
  requiredActions: [],
  actions: [{ id: "go", label: "Go with this", variant: "primary", default: true }],
  createdAt: 1_790_000_000_000,
  lifecycleId: "5b0e8c14-7a29-4d63-b1f8-3c9d2e6a7f50",
  offerId: "0c7d5e92-3b1a-4f68-9e24-8a6b1d0f3c75",
};

/** Finished work, with a way of its own beside the merge. */
const MERGE_CARD = {
  ...CODES,
  id: "card-9f2c1a7b-merge",
  title: "Shipping is counted once an order",
  body: `<p>An order with two parcels pays <strong>one fee</strong>.</p><fieldset><legend>How does it go out?</legend>${option("how", "notes", "With the notes", " data-inf-recommended")}${option("how", "quiet", "With no word")}</fieldset>`,
  actions: [
    { id: "again", label: "Look again", variant: "secondary" },
    { id: "merge", label: "Merge", variant: "primary", default: true, effect: { kind: "merge", after: "close" } },
    { id: "discard", label: "Discard", variant: "ghost", effect: { kind: "settle", mode: "discard" } },
  ],
};

const engineCard = (card: object): EngineCard => card as unknown as EngineCard;

/** The card, in the popup where there is room for it, else in a tab. */
async function openCard({ screen, panel, tab }: OwnCrew, title: string, size: "wide" | "narrow" = "wide"): Promise<{ card: Locator; body: FrameLocator }> {
  if (size === "narrow") await panel.getByText(title).click();
  else await (await screen()).getByRole("complementary", { name: "Waiting on you" }).getByText(title).click();
  const card = (size === "narrow" ? tab : await screen()).getByRole("article", { name: title });
  await expect(card).toBeVisible();
  return { card, body: card.frameLocator("iframe") };
}

for (const { theme, size } of LOOKS)
  test(`a plan shows when each part and step starts, and its critique, ${size}, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: size === "wide" ? 1288 : AROUND + 374, height: 900 });
    await withOwnCrew(
      page,
      async (crew) => {
        const { engine, fake, news } = crew;
        fake.setTheme(theme);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`plan-${name}-${size}-${theme}.png`) });
        const put = (critique: CritiqueState) => {
          engine.open = [engineCard(planCard(critique))];
          news();
        };
        engine.answers["inf:cards:act"] = () => {
          put("starting");
          return {};
        };
        const { card, body } = await openCard(crew, PLAN_TITLE, size);
        await expect(card.getByText("Steps only you can do")).toHaveCount(0);
        await expect(body.getByText("Steps only you can do")).toHaveCount(1);
        await picture("top");

        const ticks = body.getByRole("checkbox", { name: /^Careful review of part \d/ });
        await expect(ticks).toHaveCount(4);
        await expect(ticks.nth(0)).toBeChecked();
        await expect(body.locator("[data-crew-tag='Recommended']")).toHaveCount(1);
        await expect(body.locator("[data-crew-tag='Default']")).toHaveCount(1);
        // A mark that has a line of its own starts where the words of its option do.
        const gap = await body.locator(".inf-plan-careful .crew-gap").evaluate((space) => Math.round(space.getBoundingClientRect().width));
        expect(gap).toBe(size === "wide" ? 7 : 0);
        await ticks.nth(1).check();
        // Each row's lines reach into the next row's.
        const gaps = await body.locator(".inf-gantt").evaluateAll((tracks) => tracks.slice(1).map((track, at) => track.getBoundingClientRect().top - (tracks[at]?.getBoundingClientRect().bottom ?? 0)));
        expect(gaps).toHaveLength(4);
        for (const gap of gaps) expect(Math.abs(gap)).toBeLessThanOrEqual(1);
        expect(await body.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
        await body.getByText("A bar shows the order").scrollIntoViewIfNeeded();
        await picture("parts");

        await body.getByRole("radio", { name: "Yes, with this plan" }).check();
        const critique = card.getByRole("button", { name: /^Critique/ });
        await expect(critique).toHaveAttribute("title", /Another agent reads the plan/);
        await card.getByRole("textbox", { name: "Anything to add?" }).fill("Look at the emails first");
        await critique.click();
        await expect(body.getByText("Critique: starting.")).toBeInViewport();
        await expect(critique).toHaveCount(0);
        // The words went to the critic; what was picked waits for the plan's own answer.
        await expect(card.getByRole("textbox", { name: "Anything to add?" })).toHaveValue("");
        await expect(body.getByRole("radio", { name: "Yes, with this plan" })).toBeChecked();
        await expect(ticks.nth(1)).toBeChecked();
        await expect(card.getByRole("button", { name: /^Approve plan/ })).toBeEnabled();
        const [, id, action, , given] = engine.asked.find(([request]) => request === "inf:cards:act") ?? [];
        expect([id, action, given]).toMatchObject([planCard().id, "critique", { answers: expect.arrayContaining([{ name: "anything_else", values: [], changed: true, written: "Look at the emails first" }]) as unknown }]);

        for (const [state, words, button] of [
          ["done", "Critique: done on Opus. Serious: 0. Worth raising: 2.", []],
          ["earlier", "Critique: done on Opus, on an earlier version of this plan.", ["Critique again⌘2"]],
          ["failed", "Critique: not run, because no model can take it now.", ["Critique⌘2"]],
        ] as const) {
          put(state);
          await expect(body.getByText(words)).toBeInViewport();
          await expect(critique).toHaveText([...button]);
          await picture(state);
        }
      },
      ({ open }) => void open.push(engineCard(planCard())),
    );
  });

for (const { theme, size } of LOOKS)
  test(`the count says how far you are with a card's questions, and its arrows go through them, ${size}, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: size === "wide" ? 1288 : AROUND + 374, height: 760 });
    await withOwnCrew(
      page,
      async (crew) => {
        const { engine, fake } = crew;
        fake.setTheme(theme);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`count-${name}-${size}-${theme}.png`) });
        const { card, body } = await openCard(crew, CODES.title, size);
        const count = card.getByRole("button", { name: / of 3 picked/ });
        const [before, after, go] = ["Previous question", "Next question", "Go with this"].map((name) => card.getByRole("button", { name })) as [Locator, Locator, Locator];
        const here = body.locator("[data-crew-here] > legend");
        await expect(count).toHaveText("0 of 3 picked · 2 defaults · 1 to answer");
        await expect(go).toHaveAttribute("aria-disabled", "true");
        await picture("none");

        // One after another, also pressed fast, round past the last, and into a fold.
        for (const words of ["Where does the code go?", "What does a wrong code do?", "Do two codes add up?", "Where does the code go?"]) {
          await after.click();
          await expect(here).toHaveText(words);
          await expect(here).toBeInViewport({ ratio: 1 });
          await expect(after).toBeFocused();
        }
        await before.click();
        await expect(here).toHaveText("Do two codes add up?");
        await expect(here).toHaveCount(0);

        // The main button still takes to what it waits for, and the arrows go on from there.
        await page.keyboard.press("Meta+1");
        await expect(body.locator("[data-crew-wanted] > legend")).toHaveText("Where does the code go?");
        await expect(body.locator("[data-crew-wanted] > legend")).toBeInViewport({ ratio: 1 });
        await expect(body.getByRole("radio", { name: "In the basket" })).toBeFocused();
        await picture("wanted");
        await after.click();
        await expect(here).toHaveText("What does a wrong code do?");

        await body.getByRole("radio", { name: "In the basket" }).check();
        await expect(count).toHaveText("1 of 3 picked · 2 defaults");
        await expect(go).not.toHaveAttribute("aria-disabled");
        await count.click();
        await expect(here).toHaveText("What does a wrong code do?");
        await picture("one");

        // A press on the count passes over what is picked.
        await body.getByRole("radio", { name: "It says only" }).check();
        await expect(count).toHaveText("2 of 3 picked · 1 default");
        await body.getByRole("radio", { name: "In the basket" }).focus();
        await count.click();
        await expect(here).toHaveText("Do two codes add up?");
        await body.getByRole("radio", { name: "Yes, both count" }).check();
        await expect(count).toHaveText("3 of 3 picked");
        await expect(count).toHaveAttribute("title", "Go to the next question");
        expect(engine.asked.filter(([request]) => request === "inf:cards:act")).toEqual([]);
      },
      ({ open }) => void open.push(engineCard(CODES)),
    );
  });

test("a plan's ticks are no question to go through", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { card } = await openCard(crew, PLAN_TITLE);
      await expect(card.getByRole("button", { name: "0 of 1 picked · 1 default" })).toBeVisible();
      await expect(card.getByRole("button", { name: "Next question" })).toHaveCount(0);
    },
    ({ open }) => void open.push(engineCard(planCard())),
  );
});

for (const { theme, size } of LOOKS)
  test(`a line under the title says what you asked, and the head which model wrote it, ${size}, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: size === "wide" ? 1288 : AROUND + 374, height: 760 });
    await withOwnCrew(
      page,
      async (crew) => {
        const { engine, fake, news } = crew;
        fake.setTheme(theme);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`asked-${name}-${size}-${theme}.png`) });
        const { card, body } = await openCard(crew, CODES.title, size);
        const line = card.getByRole("button", { name: /^You replied/ });
        const model = card.getByTitle("Written by Opus 5.6, medium effort");
        await expect(model).toHaveText("Opus · medium");
        await expect(model.getByText("medium")).toBeVisible({ visible: size === "wide" });
        await expect(line).toHaveAttribute("aria-expanded", "false");
        await expect(body.getByText("Where does the code go?")).toBeVisible();
        const folded = await line.boundingBox();
        expect(folded?.height).toBe(24);
        await picture("line");
        await line.click();
        await expect(line).toHaveAttribute("aria-expanded", "true");
        await expect(line.getByText("If there is more than one good way")).toBeVisible();
        await expect(line.getByText("On the card “What do buyers write to us?”")).toBeAttached();
        expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await picture("open");
        await aMoment(page);
        await line.click();
        await expect(line).toHaveAttribute("aria-expanded", "false");

        // It keeps clear of a chart of risk.
        const low = { level: "low", why: "A plain revert." };
        engine.open = [engineCard({ ...CODES, offerId: "7d1c4b88-6e2f-4a05-8c39-1b5f0e9d2a64", risk: { declared: Object.fromEntries(["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [name, low])) } })];
        news();
        await expect(card.locator("[data-charted]")).toBeVisible();
        expect((await line.boundingBox())?.height).toBe(24);
        await picture("charted");
        const [end, start] = await Promise.all([line.boundingBox(), card.locator("[data-charted] > div").last().boundingBox()]);
        // In a narrow card the names of the chart's axes may lie over the line's end, as over the title's.
        const over = (end?.x ?? 0) + (end?.width ?? 0) - (start?.x ?? 0);
        expect(over).toBeLessThanOrEqual(size === "wide" ? 0 : 60);
      },
      ({ open }) => void open.push(engineCard(CODES)),
    );
  });

for (const { theme, size } of LOOKS)
  test(`⌘1 presses a card's main button and ⌘2 the one before it, wherever the keyboard is, ${size}, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: size === "wide" ? 1288 : AROUND + 374, height: 760 });
    await withOwnCrew(
      page,
      async (crew) => {
        const { engine, fake } = crew;
        fake.setTheme(theme);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`keys-${name}-${size}-${theme}.png`) });
        const acts = () => engine.asked.filter(([request]) => request === "inf:cards:act").map(([, , button]) => button);
        let release = () => {};
        engine.answers["inf:cards:act"] = () => new Promise((done) => (release = () => done({ refusal: "Its checks have not passed." })));
        const { card, body } = await openCard(crew, MERGE_CARD.title, size);
        const field = card.getByRole("textbox", { name: "Anything to add?" });
        const [again, merge] = ["Look again", "Merge"].map((name) => card.getByRole("button", { name, exact: true })) as [Locator, Locator];
        // A button keeps its key where the foot has no room for one line.
        await expect(card.locator("footer").getByRole("button", { name: /^(Discard|Look again|Merge)$/ })).toHaveText(size === "wide" ? ["Discard⌘3", "Look again⌘2", "Merge⌘1"] : ["Look again⌘2", "Merge⌘1", "Discard⌘3"]);
        await expect(merge).toHaveAttribute("aria-keyshortcuts", "Meta+1");
        await expect(again).toHaveAttribute("title", "Look again (⌘2)");
        await picture("marks");
        await aMoment(page);

        // It asks again where the button does; a key that is held, or pressed twice at once, is one press.
        await field.fill("Not needed any more");
        await field.press("Meta+3");
        await field.press("Meta+3");
        await expect(card.getByRole("alert")).toContainText("Press Discard again to do it.");
        expect(acts()).toEqual([]);
        await aMoment(page);
        await page.keyboard.down("Meta");
        for (let held = 0; held < 4; held += 1) await page.keyboard.down("Digit2");
        await page.keyboard.up("Digit2");
        await page.keyboard.up("Meta");
        await expect.poll(acts).toEqual(["again"]);

        // While that is on its way every button is off, and so is its key; Pomade is not handed one of the card's keys.
        await aMoment(page);
        await expect(merge).toBeDisabled();
        await page.keyboard.press("Meta+1");
        await aMoment(page);
        expect(acts()).toEqual(["again"]);
        release();
        await expect(card.getByRole("alert")).toHaveText("Your answer was not taken. Its checks have not passed.");
        await expect(merge).toBeEnabled();

        // In the body too. No other key of the numbers is one of the card's.
        await body.getByRole("radio", { name: "With the notes" }).focus();
        await page.keyboard.press("Meta+4");
        await page.keyboard.press("Meta+Shift+1");
        await aMoment(page);
        expect(acts()).toEqual(["again"]);
        await body.getByRole("radio", { name: "With the notes" }).focus();
        await page.keyboard.press("Meta+1");
        await expect.poll(acts).toEqual(["again", "merge"]);
      },
      ({ open }) => void open.push(engineCard(MERGE_CARD)),
    );
  });

test("a card's keys press in the tab that has the keyboard alone, and what is no key of the card's goes to Pomade", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { engine, fake, panel, tab } = crew;
      const acts = () => engine.asked.filter(([request]) => request === "inf:cards:act").map(([, card, button]) => [card, button]);
      await panel.getByText(PLAN_TITLE).click();
      await expect(tab.getByRole("article", { name: PLAN_TITLE })).toBeVisible();
      const screen = await crew.screen();
      await screen.getByRole("complementary", { name: "Waiting on you" }).getByText(MERGE_CARD.title).click();
      const merge = screen.getByRole("article", { name: MERGE_CARD.title });
      await expect(merge).toBeVisible();
      await aMoment(page);
      await merge.getByRole("textbox", { name: "Anything to add?" }).focus();
      await page.keyboard.press("Meta+4");
      await expect.poll(() => fake.keys.map(({ code }) => code)).toEqual(["Digit4"]);
      await page.keyboard.press("Meta+1");
      await expect.poll(acts).toEqual([[MERGE_CARD.id, "merge"]]);
      await aMoment(page);
      expect(acts()).toHaveLength(1);
      expect(fake.keys).toHaveLength(1);
    },
    ({ open }) => void open.push(engineCard(MERGE_CARD), engineCard(planCard())),
  );
});
