// The chart that stands in the place of a question's options, over the backend's real answers.

import { expect, type FrameLocator, type Locator, test } from "@playwright/test";

import type { EngineCard, EnginePast } from "../src/backend/engine/cardShapes";
import { type OwnCrew, withOwnCrew } from "./support/ownCrew";
import { aMoment } from "./support/pace";

/** What the window has around a tab. */
const AROUND = 284;
const LOOKS = (["light", "dark"] as const).flatMap((theme) => (["wide", "narrow"] as const).map((size) => ({ theme, size })));

type Option = { value: string; words: string; marks?: string; levels: [level: string, why: string][] };
type Asked = { name: string; legend: string; headings: string[]; options: Option[]; type?: "radio" | "checkbox"; required?: boolean; more?: string };

const input = ({ name, type = "radio", required }: Asked, value: string, words: string, marks = ""): string => `<label><input type="${type}" name="${name}" value="${value}"${required ? " required" : ""}${marks}> ${words}</label>`;
const row = ({ value, words, levels }: Option): string => `<tr data-inf-option="${value}"><th>${words.split(" ").slice(0, 2).join(" ")}</th>${levels.map(([level, why]) => `<td data-inf-level="${level}">${why}</td>`).join("")}</tr>`;
const weighed = ({ headings, options }: Asked): string => `<table data-inf-tradeoff><tr><th></th>${headings.map((heading) => `<th>${heading}</th>`).join("")}</tr>${options.map(row).join("")}</table>`;
const question = (asked: Asked): string => `<fieldset><legend>${asked.legend}</legend>${asked.options.map(({ value, words, marks }) => input(asked, value, words, marks)).join("\n")}${asked.more ?? ""}${weighed(asked)}</fieldset>`;

const PLACE: Asked = {
  name: "place",
  legend: "Where does the code go?",
  headings: ["Easy to find", "Quick to build"],
  required: true,
  options: [
    { value: "basket", words: "In the basket, above the total", marks: " data-inf-recommended", levels: [["high", "seen before anybody pays"], ["medium", "2 screens change"]] },
    { value: "pay", words: "On the payment page, under the card number", marks: " data-inf-current", levels: [["low", "found by one in three"], ["high", "nothing to do"]] },
    { value: "link", words: "Behind a link on every step: “I have a code”", levels: [["medium", "on every step, but small"], ["low", "5 screens change"]] },
  ],
  more: `<label><input type="radio" name="place" value="" required data-inf-write-in> Something else</label>`,
};
const WRONG: Asked = {
  name: "wrong",
  legend: "What does a wrong code do?",
  headings: ["Clear", "Hard to guess", "Quick to build"],
  options: [
    { value: "why", words: "It says why: unknown, too late or used up", marks: " data-inf-recommended", levels: [["high", "the buyer knows what to do"], ["medium", "tells which codes exist"], ["medium", "3 messages"]] },
    { value: "no", words: "It says only that the code does not work", levels: [["low", "the buyer writes to support"], ["high", "tells nothing"], ["high", "1 message"]] },
    { value: "best", words: "It offers the best code that does work", levels: [["high", "the buyer gets a price at once"], ["low", "gives codes away"], ["low", "needs a search over all codes"]] },
  ],
};
/** Two of these share a place on the plane. */
const TOLD: Asked = {
  name: "told",
  legend: "Who is told of a new code?",
  type: "checkbox",
  headings: ["Reach", "Save cost"],
  options: [
    { value: "mail", words: "Everybody, by <b>mail</b>", marks: " data-inf-recommended", levels: [["high", ""], ["medium", ""]] },
    { value: "shop", words: "Whoever opens the shop", levels: [["medium", ""], ["high", ""]] },
    { value: "paper", words: "Buyers of last year, by paper mail", levels: [["medium", ""], ["low", ""]] },
    { value: "basket", words: "Whoever has a full basket", marks: " data-inf-recommended", levels: [["medium", ""], ["high", ""]] },
  ],
};
const card = (id: string, body: string, more: object = {}) => ({
  id: `card-9f2c1a7b-${id}`,
  taskId: "9f2c1a7b",
  author: "crewmate",
  priority: 50,
  title: "Where does a discount code go at checkout?",
  meta: "SHOP-9 Shipping",
  model: "Claude Opus 5.6",
  modelEffort: "medium",
  status: "ready",
  body,
  requiredActions: [],
  actions: [{ id: "go", label: "Go with this", variant: "primary", default: true }],
  createdAt: 1_790_000_000_000,
  lifecycleId: "5b0e8c14-7a29-4d63-b1f8-3c9d2e6a7f50",
  offerId: "0c7d5e92-3b1a-4f68-9e24-8a6b1d0f3c75",
  ...more,
});
const LEAD = "<p>The code goes in on the payment page today. Of the last 60 questions to support, 41 asked where it is.</p>";
const CODES = card("codes", LEAD + [PLACE, WRONG, TOLD].map(question).join(""));
const TITLE = CODES.title;
const engineCard = (made: object): EngineCard => made as unknown as EngineCard;

async function openCard({ screen, panel, tab }: OwnCrew, size: "wide" | "narrow" = "wide"): Promise<{ card: Locator; body: FrameLocator }> {
  if (size === "narrow") await panel.getByText(TITLE).click();
  else await (await screen()).getByRole("complementary", { name: "Waiting on you" }).getByText(TITLE).click();
  const shown = (size === "narrow" ? tab : await screen()).getByRole("article", { name: TITLE });
  await expect(shown).toBeVisible();
  return { card: shown, body: shown.frameLocator("iframe") };
}

const answered = (made: ReturnType<typeof card>, answers: object[]) => {
  const { offerId: _offer, lifecycleId: _lifecycle, status: _status, priority: _priority, createdAt: _created, ...past } = made;
  const at = made.createdAt + 120_000;
  return { id: made.id, at, unheard: false, card: engineCard(made), past: { ...past, ending: { how: "chose", at, actionId: "go", label: "Go with this", by: "captain" }, answers, messages: [] } as unknown as EnginePast };
};
const formsOf = (body: FrameLocator) => body.locator(".crew-chart").evaluateAll((charts) => charts.map((chart) => (chart as HTMLElement).dataset.form));
const isInside = (body: FrameLocator) => body.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth);
const tileOf = (body: FrameLocator, words: string): Locator => body.locator(".crew-tile").filter({ hasText: words });

for (const { theme, size } of LOOKS)
  test(`a question's options are picked on their chart, ${size}, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: size === "wide" ? 1288 : AROUND + 374, height: 1000 });
    await withOwnCrew(
      page,
      async (crew) => {
        const { engine, fake, news } = crew;
        fake.setTheme(theme);
        const { card: shown, body } = await openCard(crew, size);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`chart-${name}-${size}-${theme}.png`) });
        const count = shown.getByRole("button", { name: / of 3 picked/ });
        expect(await formsOf(body)).toEqual(size === "wide" ? ["plane", "figures", "plane"] : ["lines", "lines", "lines"]);
        await expect(count).toHaveText("0 of 3 picked · 2 defaults · 1 to answer");
        await expect(tileOf(body, "On the payment page").locator("label")).toHaveAttribute("data-crew-current", "");
        await expect(tileOf(body, "In the basket").locator("[data-crew-tag=Recommended]")).toBeVisible();
        expect(await isInside(body)).toBe(true);
        await picture("first");
        await body.getByText("Why, as a table").nth(1).scrollIntoViewIfNeeded();
        await picture("second");
        await body.getByText("Why, as a table").nth(2).scrollIntoViewIfNeeded();
        await picture("third");

        // On the words, on the control and beside both.
        await body.getByText("In the basket, above the total").click();
        await expect(body.getByRole("radio", { name: "In the basket" })).toBeChecked();
        await tileOf(body, "It offers the best code").click({ position: size === "wide" ? { x: 80, y: 30 } : { x: 160, y: 45 } });
        await expect(body.getByRole("radio", { name: "It offers the best code" })).toBeChecked();
        await body.getByRole("checkbox", { name: "Whoever opens the shop" }).click();
        await expect(count).toHaveText("3 of 3 picked");
        await body.getByText("Why, as a table").nth(1).click();
        await expect(body.getByRole("cell", { name: "gives codes away" })).toBeVisible();
        await body.locator("fieldset").nth(1).scrollIntoViewIfNeeded();
        expect(await isInside(body)).toBe(true);
        await picture("picked");

        engine.open = [];
        engine.closed = [
          answered(CODES, [
            { name: "place", values: ["pay"], labels: ["On the payment page, under the card number"], changed: true },
            { name: "wrong", values: ["why"], labels: ["It says why: unknown, too late or used up"], changed: false, skipped: true },
            { name: "told", values: ["mail", "shop"], changed: true },
          ]),
        ];
        news();
        await expect(shown.getByText("You chose Go with this")).toBeVisible();
        await expect(tileOf(body, "On the payment page").getByRole("radio")).toBeChecked();
        await tileOf(body, "In the basket").click({ position: { x: 4, y: 4 } });
        await expect(tileOf(body, "On the payment page").getByRole("radio")).toBeChecked();
        await expect(body.locator("input:not(:disabled)")).toHaveCount(0);
        await picture("answered");
      },
      ({ open }) => void open.push(engineCard(CODES)),
    );
  });

test("a chart's options answer as plain ones do: defaults, several picks, one's own words, the count, the keys, a new version", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { engine, news } = crew;
      const { card: shown, body } = await openCard(crew);
      const count = shown.getByRole("button", { name: / of 3 picked/ });
      const here = body.locator("[data-crew-here] > legend");

      // The main button takes to the question that waits, and the keyboard goes through its options in the author's order.
      await aMoment(page);
      await page.keyboard.press("Meta+1");
      await expect(body.locator("[data-crew-wanted] > legend")).toHaveText("Where does the code go?");
      const basket = body.getByRole("radio", { name: "In the basket" });
      await expect(basket).toBeFocused();
      await expect(basket).toHaveAccessibleDescription("Easy to find: high, seen before anybody pays. Quick to build: medium, 2 screens change");
      await page.screenshot({ path: info.outputPath("chart-wanted.png") });
      await page.keyboard.press("ArrowDown");
      await expect(body.getByRole("radio", { name: "On the payment page" })).toBeChecked();
      await page.keyboard.press("ArrowDown");
      await expect(body.getByRole("radio", { name: "Behind a link" })).toBeChecked();
      await page.keyboard.press("ArrowDown");
      await expect(body.getByRole("radio", { name: "Something else" })).toBeChecked();
      await expect(count).toHaveText("0 of 3 picked · 2 defaults · 1 to answer");
      const own = body.getByRole("textbox", { name: "Your own answer to: Where does the code go?" });
      await own.fill("On the account page");
      await expect(count).toHaveText("1 of 3 picked · 2 defaults");
      await shown.getByRole("button", { name: "Next question" }).click();
      await expect(here).toHaveText("What does a wrong code do?");
      await shown.getByRole("button", { name: "Next question" }).click();
      await expect(here).toHaveText("Who is told of a new code?");

      // The first tick takes the defaults along.
      await tileOf(body, "Whoever opens the shop").click({ position: { x: 4, y: 4 } });
      for (const name of ["Everybody, by mail", "Whoever opens the shop", "Whoever has a full basket"]) await expect(body.getByRole("checkbox", { name })).toBeChecked();
      await tileOf(body, "Whoever has a full basket").click({ position: { x: 4, y: 4 } });
      await expect(body.getByRole("checkbox", { name: "Whoever has a full basket" })).not.toBeChecked();
      await expect(count).toHaveText("2 of 3 picked · 1 default");

      // A new version has a bar beside the chart that is new, and none in a tile.
      const body2 = CODES.body.replace("In the basket, above the total", "In the basket, over the total");
      engine.open = [engineCard({ ...CODES, body: body2, offerId: "7d1c4b88-6e2f-4a05-8c39-1b5f0e9d2a64", changes: { at: CODES.createdAt + 60_000, added: 1, removed: 0, rewritten: false, marks: [body2.indexOf('<label><input type="radio" name="place" value="basket"')] } })];
      news();
      await expect(body.getByText("In the basket, over the total")).toBeVisible();
      await expect(body.locator(".crew-chart[data-crew-new]")).toHaveCount(1);
      await expect(body.locator("[data-crew-new]")).toHaveCount(1);
      await expect(own).toHaveValue("On the account page");
      await expect(body.getByRole("checkbox", { name: "Whoever opens the shop" })).toBeChecked();
      await expect(count).toHaveText("2 of 3 picked · 1 default");
      await page.screenshot({ path: info.outputPath("chart-new.png") });

      // As after a restart: what was picked is there again.
      await expect.poll(() => JSON.stringify(crew.fake.state)).toContain('"mail","shop"');
      await page.reload();
      const again = await openCard(crew, "narrow");
      await expect(again.body.getByRole("textbox", { name: "Your own answer to: Where does the code go?" })).toHaveValue("On the account page");
      await expect(again.body.getByRole("checkbox", { name: "Whoever opens the shop" })).toBeChecked();
      await expect(again.body.getByRole("checkbox", { name: "Whoever has a full basket" })).not.toBeChecked();
      await expect(again.card.getByRole("button", { name: / of 3 picked/ })).toHaveText("2 of 3 picked · 1 default");

      await aMoment(page);
      await again.card.getByRole("button", { name: "Go with this" }).click();
      const [, , , , given] = await expect.poll(() => engine.asked.find(([request]) => request === "inf:cards:act")).toBeDefined().then(() => engine.asked.find(([request]) => request === "inf:cards:act") ?? []);
      expect(given).toEqual({
        answers: [
          { name: "place", values: [], changed: true, written: "On the account page" },
          { name: "wrong", values: ["why"], labels: ["It says why: unknown, too late or used up"], changed: false, skipped: true },
          { name: "told", values: ["mail", "shop"], labels: ["Everybody, by mail", "Whoever opens the shop"], changed: true },
        ],
      });
    },
    ({ open }) => void open.push(engineCard(CODES)),
  );
});

test("a comment is made on one option of a chart", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { card: shown, body } = await openCard(crew);
      const mode = shown.getByRole("button", { name: "Comment", exact: true });
      await mode.click();
      await expect(mode).toHaveAttribute("aria-pressed", "true");
      await expect(shown.getByText("Click a part of the card, or select words in it")).toBeVisible();
      const box = (await tileOf(body, "Behind a link").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      const field = shown.getByRole("form", { name: "Comment on this part" }).getByRole("textbox");
      // The mode is on in the head a moment before it is in the body.
      await expect(async () => {
        await page.mouse.move(box.x + 24, box.y + box.height / 2, { steps: 3 });
        await page.mouse.down();
        await page.mouse.up();
        await expect(field).toBeFocused({ timeout: 500 });
      }).toPass();
      await field.fill("On every step?");
      await field.press("Enter");
      await expect(shown.getByRole("list", { name: "Comments not sent" })).toContainText("Behind a link on every step");
      await expect(body.locator("input:checked")).toHaveCount(0);
    },
    ({ open }) => void open.push(engineCard(CODES)),
  );
});

const [BASKET, PAY] = PLACE.options as [Option, Option];
const labels = (asked: Asked, between = "\n"): string => asked.options.map(({ value, words, marks }) => input(asked, value, words, marks)).join(between);
const TWO = { ...PLACE, options: [BASKET, PAY] };
/** Each has options that the table does not stand for one by one. */
const MISFITS: Record<string, string> = {
  "an option without a row": `<fieldset><legend>Q</legend>${labels(PLACE)}${weighed(TWO)}</fieldset>`,
  "a row without an option": `<fieldset><legend>Q</legend>${labels(TWO)}${weighed(PLACE)}</fieldset>`,
  "two rows for one option": `<fieldset><legend>Q</legend>${labels(TWO)}${weighed({ ...TWO, options: [BASKET, { ...PAY, value: "basket" }] })}</fieldset>`,
  "a cell without a level": `<fieldset><legend>Q</legend>${labels(TWO)}${weighed(TWO).replace(' data-inf-level="high"', "")}</fieldset>`,
  "a cell too many": `<fieldset><legend>Q</legend>${labels(TWO)}${weighed(TWO).replace("</tr></table>", "<td>more</td></tr></table>")}</fieldset>`,
  "one heading": `<fieldset><legend>Q</legend>${labels(TWO)}${weighed({ ...TWO, headings: ["Clear"], options: TWO.options.map((option) => ({ ...option, levels: option.levels.slice(0, 1) })) })}</fieldset>`,
  "words between the options": `<fieldset><legend>Q</legend>${labels(TWO, "<p>Seen by everybody.</p>")}${weighed(TWO)}</fieldset>`,
  "options in a select": `<fieldset><legend>Q</legend><select name="place"><option value="basket">${BASKET.words}</option><option value="pay">${PAY.words}</option></select>${weighed(TWO)}</fieldset>`,
};

test("a table that does not stand for a question's options leaves them plain, each with its words", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { engine, news } = crew;
      const { body } = await openCard(crew);
      for (const [at, [name, markup]] of Object.entries(MISFITS).entries()) {
        engine.open = [engineCard(card("codes", `<p>${name}</p>${markup}`, { offerId: `0000000${at + 1}-93d2-4c11-8a55-0b7a3c1d9e01` }))];
        news();
        await expect(body.getByText(name, { exact: true })).toBeVisible();
        await expect(body.locator(".crew-chart"), name).toHaveCount(0);
        await expect(body.getByRole("table"), name).toBeVisible();
        const wording = name === "options in a select" ? body.getByRole("combobox") : body.locator("body");
        for (const { words } of TWO.options) await expect(wording, name).toContainText(words);
        if (at === 0) await page.screenshot({ path: info.outputPath("chart-misfit.png") });
      }
    },
    ({ open }) => void open.push(engineCard(CODES)),
  );
});

/** As authors also write them, each to be drawn. */
const WAYS: Record<string, string> = {
  "after its question": `<fieldset><legend>Other</legend>${input({ ...PLACE, name: "other" }, "basket", "Another basket")}</fieldset><fieldset><legend>Q</legend>${labels(TWO)}</fieldset>${weighed(TWO)}`,
  "with no fieldset": `<p>Q</p>${labels(TWO, "<br>")}${weighed(TWO)}`,
  "before its options": `<fieldset><legend>Q</legend>${weighed(TWO)}${labels(TWO)}</fieldset>`,
  "each in a list": `<fieldset><legend>Q</legend><ul>${TWO.options.map(({ value, words }) => `<li>${input(TWO, value, words)}<small>More on ${value}</small></li>`).join("")}</ul>${weighed(TWO)}</fieldset>`,
  "labels beside their controls": `<fieldset><legend>Q</legend>${TWO.options.map(({ value, words }) => `<div class="inf-row"><input type="radio" name="place" id="of-${value}" value="${value}"><label for="of-${value}">${words}</label></div>`).join("")}${weighed(TWO)}</fieldset>`,
  "rows in another order": `<fieldset><legend>Q</legend>${labels(TWO)}${weighed({ ...TWO, options: [PAY, BASKET] })}</fieldset>`,
};

test("a table is drawn wherever its author put it and however the options are written", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { engine, news } = crew;
      const { body } = await openCard(crew);
      for (const [at, [name, markup]] of Object.entries(WAYS).entries()) {
        engine.open = [engineCard(card("codes", `<h3>${name}</h3>${markup}`, { offerId: `0000000${at + 1}-93d2-4c11-8a55-0b7a3c1d9e01` }))];
        news();
        await expect(body.getByRole("heading", { name })).toBeVisible();
        await expect(body.locator(".crew-tile"), name).toHaveCount(2);
        await expect(body.locator(".crew-tile input"), name).toHaveCount(2);
        await tileOf(body, "On the payment page").click({ position: { x: 3, y: 3 } });
        await expect(body.getByRole("radio", { name: "On the payment page" }), name).toBeChecked();
        await page.screenshot({ path: info.outputPath(`chart-way-${at}.png`) });
      }
    },
    ({ open }) => void open.push(engineCard(CODES)),
  );
});

test("a chart takes the form its room and its words allow", async ({ page }, info) => {
  const many = (count: number) => ["Clear", "Hard to guess", "Quick to build", "Reach", "Save cost"].slice(0, count);
  const of = (count: number, headings: string[], words = "Say"): Asked => ({ name: "say", legend: "Q", headings, options: Array.from({ length: count }, (_, at) => ({ value: `o${at}`, words: `${words} ${at}`, levels: headings.map((_heading, index): [string, string] => [["low", "medium", "high"][(at + index) % 3] ?? "low", ""]) })) });
  const FORMS: [name: string, asked: Asked, forms: string[]][] = [
    ["four of four", of(4, many(4)), ["figures", "lines"]],
    ["five of three", of(5, many(3)), ["figures", "lines"]],
    ["two of five", of(2, many(5)), ["figures", "lines"]],
    ["long names", of(3, ["Works without a connection to the internet", "Keeps what was written before", "Clear"]), ["figures", "lines"]],
    ["short words", of(4, many(2)), ["plane", "plane"]],
    ["long words", of(3, many(2), "Each buyer gets one line under the total that says what the code did, what it did not do, and how to take it away again before the order is paid for, on every page of the shop and in the mail that follows:"), ["lines", "lines"]],
  ];
  await withOwnCrew(
    page,
    async (crew) => {
      const { engine, news } = crew;
      const { body } = await openCard(crew, "narrow");
      for (const [at, [name, asked, [wide, narrow]]] of FORMS.entries()) {
        engine.open = [engineCard(card("codes", `<h3>${name}</h3>${question(asked)}`, { offerId: `0000000${at + 1}-93d2-4c11-8a55-0b7a3c1d9e01` }))];
        news();
        for (const [form, width] of [[wide, 1100], [narrow, AROUND + 374], [wide, 1100]] as const) {
          await page.setViewportSize({ width, height: 900 });
          await expect(body.getByRole("heading", { name })).toBeVisible();
          await expect(body.locator(".crew-chart"), `${name}, ${width}`).toHaveAttribute("data-form", String(form));
          expect(await isInside(body), name).toBe(true);
          await page.screenshot({ path: info.outputPath(`chart-form-${at}-${width}.png`) });
        }
      }
    },
    ({ open }) => void open.push(engineCard(CODES)),
  );
});
