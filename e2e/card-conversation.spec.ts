// Files on a message to an agent, the picks that went with one, and the search in a card, over the backend's real answers.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";

import type { EngineCard, EngineMessage, EnginePast } from "../src/backend/engine/cardShapes";
import { type OwnCrew, withOwnCrew } from "./support/ownCrew";
import { aMoment } from "./support/pace";

/** What the window has around a tab. */
const AROUND = 284;
const LOOKS = (["light", "dark"] as const).flatMap((theme) => (["wide", "narrow"] as const).map((size) => ({ theme, size })));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==", "base64");
const SHELF = { name: "basket-now.png", mimeType: "image/png", buffer: PNG };
const PRICES = { name: "codes-of-last-year.csv", mimeType: "text/csv", buffer: Buffer.from("SPRING,10\n") };

const CODES = {
  id: "card-9f2c1a7b-codes",
  taskId: "9f2c1a7b",
  author: "crewmate",
  priority: 50,
  title: "Where does a discount code go at checkout?",
  meta: "SHOP-9 Shipping",
  model: "Claude Opus 5.6",
  modelEffort: "medium",
  status: "ready",
  asked: { at: 1_789_999_000_000, text: "Buyers write to us that they cannot find where to put their code. Look at it and ask me." },
  body: `<p>The code goes in on the payment page today. Of the last 60 questions to support, 41 asked where <strong>the</strong>
    code goes.</p>
    <fieldset><legend>Where does the code go?</legend>
      <label><input type="radio" name="place" value="basket" data-inf-recommended> In the basket, above the total</label>
      <label><input type="radio" name="place" value="pay"> On the payment page</label></fieldset>
    <fieldset><legend>What does a wrong code do?</legend>
      <label><input type="radio" name="wrong" value="why" data-inf-recommended> It says why</label>
      <label><input type="radio" name="wrong" value="no"> It says only that it does not work</label></fieldset>
    <label>How long does a code last? <input type="text" name="lasts" value="30 days"></label>
    <input type="hidden" name="draft" value="7">
    <details><summary>What the others do</summary><p>Two of five shops put the code in the basket.</p></details>`,
  requiredActions: [],
  actions: [{ id: "later", label: "Not now" }, { id: "go", label: "Go with this", variant: "primary", default: true }],
  createdAt: 1_790_000_000_000,
  lifecycleId: "5b0e8c14-7a29-4d63-b1f8-3c9d2e6a7f50",
  offerId: "0c7d5e92-3b1a-4f68-9e24-8a6b1d0f3c75",
};
const TITLE = CODES.title;
const engineCard = (made: object): EngineCard => made as unknown as EngineCard;
const SAID: EngineMessage[] = [
  { id: 41, who: "captain", text: "Is the code seen on a phone?", at: 1_790_000_020_000 },
  { id: 42, who: "crewmate", text: "Yes, but below the fold. The `code` field is the fourth one.", at: 1_790_000_030_000 },
];

type Sent = { text: string; answers?: EngineMessage["answers"]; images?: { name: string; data: string }[]; attachedFiles?: { name: string; data: string }[] };
const weigh = (data: string): number => Buffer.from(data, "base64").length;
const sentOf = ({ images = [], attachedFiles = [] }: Pick<Sent, "images" | "attachedFiles">): Pick<EngineMessage, "sent" | "files"> => ({
  ...(images.length > 0 ? { sent: { pictures: images.map(({ name, data }) => ({ name, bytes: weigh(data) })) } } : {}),
  ...(attachedFiles.length > 0 ? { files: attachedFiles.map(({ name, data }) => ({ name, bytes: weigh(data) })) } : {}),
});

/** The engine keeps a line as the core does, with copies of its files. */
function keepsLines({ engine }: Pick<OwnCrew, "engine">, workspace: string): void {
  engine.answers["inf:cards:reply"] = async (cardId, said) => {
    const { text, answers, ...files }: Sent = typeof said === "string" ? { text: said } : (said as Sent);
    const thread = (engine.threads[String(cardId)] ??= []);
    const id = 43 + thread.length;
    const names = [...(files.images ?? []), ...(files.attachedFiles ?? [])];
    engine.sent[`${String(cardId)}/${id}`] = await Promise.all(
      names.map(async ({ name, data }) => {
        const copy = join(workspace, engine.running.data, "attachments", String(id), name);
        await mkdir(dirname(copy), { recursive: true });
        await writeFile(copy, Buffer.from(data, "base64"));
        return copy;
      }),
    );
    thread.push({ id, who: "captain", text: names.length > 0 ? `${text}\n[attached]` : text, ...(names.length > 0 ? { words: text } : {}), at: Date.now(), ...sentOf(files), ...(answers ? { answers } : {}) });
    return { cardId, messages: thread };
  };
}

async function openCard({ screen, panel, tab }: OwnCrew, size: "wide" | "narrow" = "wide"): Promise<{ card: Locator; body: FrameLocator; field: Locator }> {
  if (size === "narrow") await panel.getByText(TITLE).click();
  else await (await screen()).getByRole("complementary", { name: "Waiting on you" }).getByText(TITLE).click();
  const card = (size === "narrow" ? tab : await screen()).getByRole("article", { name: TITLE });
  await expect(card).toBeVisible();
  return { card, body: card.frameLocator("iframe"), field: card.getByRole("textbox", { name: "Anything to add?" }) };
}
const withCard = (page: Page, use: (crew: OwnCrew) => Promise<void>, size: "wide" | "narrow" = "wide", before: (engine: OwnCrew["engine"]) => void = () => {}): Promise<void> =>
  page.setViewportSize({ width: size === "wide" ? 1288 : AROUND + 374, height: 900 }).then(() =>
    withOwnCrew(page, use, (engine, workspace) => {
      engine.open.push(engineCard(CODES));
      engine.threads[CODES.id] = [...SAID];
      keepsLines({ engine }, workspace);
      before(engine);
    }),
  );
const pick = (card: Locator, files: Parameters<Locator["setInputFiles"]>[0]) => card.locator("input[type=file]").setInputFiles(files);
/** Drags files over the card's text, or drops them there, or pastes them into the field. */
const brings = (where: Locator, act: "dragover" | "dragleave" | "drop" | "paste", names: readonly string[]) =>
  where.evaluate(
    (element, { act: type, names: given }) => {
      const data = new DataTransfer();
      for (const name of given) data.items.add(new File(["10,20"], name, { type: "text/csv" }));
      element.dispatchEvent(type === "paste" ? new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData: data }) : new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    },
    { act, names },
  );
const repliesOf = ({ engine }: OwnCrew): unknown[] => engine.asked.filter(([request]) => request === "inf:cards:reply").map(([, , said]) => said);

for (const { theme, size } of LOOKS)
  test(`files and picks go with a message, and are found again, ${size}, ${theme}`, async ({ page }, info) => {
    await withCard(
      page,
      async (crew) => {
        crew.fake.setTheme(theme);
        const { card, body, field } = await openCard(crew, size);
        const picture = (name: string) => page.screenshot({ path: info.outputPath(`talk-${name}-${size}-${theme}.png`) });
        const log = card.getByRole("log", { name: "Conversation" });
        await body.getByRole("radio", { name: "On the payment page" }).check();
        await pick(card, [SHELF, PRICES]);
        await expect(card.getByRole("button", { name: "Take away basket-now.png" })).toBeVisible();
        await expect(card.getByText("2 files go with any button")).toBeVisible();
        await field.fill("Like this, and with these codes.");
        await picture("chosen");
        await brings(card.getByRole("heading", { name: TITLE }), "dragover", ["more.csv"]);
        await expect(card).toHaveAttribute("data-over", "true");
        await picture("over");
        await brings(card.getByRole("heading", { name: TITLE }), "dragleave", ["more.csv"]);
        await card.getByRole("button", { name: "Chat" }).click();
        await expect(log.getByRole("button", { name: "basket-now.png" })).toBeVisible();
        await expect(card.getByRole("button", { name: /^Take away/ })).toHaveCount(0);
        await expect(field).toHaveValue("");
        await picture("sent");
        const picks = log.getByRole("button", { name: "settings · 3 values" });
        await picks.click();
        await expect(log.getByRole("term")).toHaveText(["Where does the code go?", "What does a wrong code do?", "How long does a code last?"]);
        await expect(log.getByRole("definition")).toHaveText(["On the payment page", "It says whyDefault", "30 days"]);
        await log.getByRole("term").last().scrollIntoViewIfNeeded();
        await picture("picks");

        await page.keyboard.press("Meta+f");
        const words = card.getByRole("textbox", { name: "Find in this card" });
        await expect(words).toBeFocused();
        await words.fill("code");
        await expect(card.getByRole("search").getByRole("status")).toHaveText(/^1 of \d+$/);
        for (let at = 0; at < 3; at += 1) await page.keyboard.press("Enter");
        await picture("found");
        await words.fill("nowhere");
        await expect(card.getByRole("search").getByRole("status")).toHaveText("None");
        await picture("none");
      },
      size,
    );
  });

test("what goes to the engine: the files whole, and how the questions stand once one is picked", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { card, body, field } = await openCard(crew);
    await pick(card, PRICES);
    await field.press("Enter");
    await expect.poll(() => repliesOf(crew)).toEqual([{ text: "", attachedFiles: [{ name: PRICES.name, data: PRICES.buffer.toString("base64") }] }]);
    const log = card.getByRole("log", { name: "Conversation" });
    await expect(log.getByRole("button", { name: PRICES.name })).toBeVisible();
    await expect(log.getByRole("button", { name: /settings/ })).toHaveCount(0);
    // Words alone go as they always did.
    await field.fill("Is it so?");
    await field.press("Enter");
    await expect.poll(() => repliesOf(crew)[1]).toBe("Is it so?");
    await body.getByRole("radio", { name: "It says only" }).check();
    await field.fill("And so?");
    await field.press("Enter");
    await expect.poll(() => repliesOf(crew)[2]).toMatchObject({ text: "And so?", answers: [{ name: "place", values: ["basket"], skipped: true }, { name: "wrong", values: ["no"], changed: true }, { name: "lasts" }, { name: "draft" }] });
    // The picks stay for the answer.
    await expect(body.getByRole("radio", { name: "It says only" })).toBeChecked();
  });
});

test("files are dropped, pasted, taken away and refused in plain words, and stay with their card", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { card, field } = await openCard(crew);
    const chips = card.getByRole("button", { name: /^Take away/ });
    await brings(card.getByRole("heading", { name: TITLE }), "drop", ["one.csv"]);
    await expect(chips).toHaveCount(1);
    await expect(card).not.toHaveAttribute("data-over", "true");
    await field.focus();
    await brings(field, "paste", ["two.csv"]);
    await expect(chips).toHaveCount(2);
    await card.getByRole("button", { name: "Take away one.csv" }).click();
    await expect(chips).toHaveCount(1);
    await expect(field).toBeFocused();
    await expect(card.getByText("1 file goes with any button")).toBeVisible();

    await pick(card, { name: "film.mov", mimeType: "video/quicktime", buffer: Buffer.alloc(26 * 1024 * 1024) });
    await expect(card.getByRole("alert")).toHaveText("film.mov is larger than 25 MB.");
    await pick(card, { name: "empty.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) });
    await expect(card.getByRole("alert")).toHaveText("empty.txt is empty, or it is a folder.");
    await pick(card, { name: "big.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(25 * 1024 * 1024) });
    await expect(card.getByRole("alert")).toHaveText("big.bin does not fit: one message takes 25 MB of files.");
    await expect(chips).toHaveCount(1);

    // The card is closed and opened again.
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    const again = await openCard(crew);
    await expect(again.card.getByRole("button", { name: "Take away two.csv" })).toBeVisible();
  });
});

test("a file that went with a message or with the answer opens by a press; one whose copy is gone says so", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { engine, fake, news, workspace } = crew;
    const { card, field } = await openCard(crew);
    await pick(card, [SHELF, PRICES]);
    await field.press("Enter");
    const log = card.getByRole("log", { name: "Conversation" });
    await log.getByRole("button", { name: SHELF.name }).click();
    const folder = `${engine.running.data}/attachments/45`;
    await expect.poll(() => fake.pictureShows).toEqual([{ paths: [`${folder}/${SHELF.name}`], start: 0 }]);
    // Pomade finds what the engine wrote; the stand-in has files of its own.
    fake.writeFile(`${folder}/${PRICES.name}`, "SPRING,10\n");
    await log.getByRole("button", { name: PRICES.name }).click();
    await expect.poll(() => JSON.stringify(fake.screenPopups("g-shop").beside)).toContain(`${folder}/${PRICES.name}`);
    engine.sent[`${CODES.id}/45`] = [join(workspace, "gone.png"), join(workspace, "gone.csv")];
    await log.getByRole("button", { name: PRICES.name }).click();
    await expect(card.getByRole("alert")).toHaveText(`The copy of ${PRICES.name} is not there any more.`);

    const { offerId: _offer, lifecycleId: _lifecycle, status: _status, priority: _priority, createdAt: _created, ...past } = CODES;
    const at = Date.now();
    engine.open = [];
    engine.closed = [{ id: CODES.id, at, unheard: false, card: engineCard(CODES), past: { ...past, ending: { how: "chose", at, actionId: "go", label: "Go with this", by: "captain" }, answers: [], messages: [], carried: { sent: { pictures: [{ name: SHELF.name, bytes: PNG.length }] } } } as unknown as EnginePast }];
    engine.sent[CODES.id] = [join(workspace, folder, SHELF.name)];
    news();
    await expect(card.getByText("You chose Go with this")).toBeVisible();
    await expect(log.getByRole("button", { name: SHELF.name })).toHaveCount(2);
    await expect(card.locator("input[type=file]")).toHaveCount(0);
    await log.getByRole("button", { name: SHELF.name }).last().click();
    await expect.poll(() => fake.pictureShows).toHaveLength(2);
  });
});

test("files go with whichever button is pressed", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { card } = await openCard(crew);
    await pick(card, SHELF);
    await aMoment(page);
    await card.getByRole("button", { name: "Go with this" }).click();
    await expect.poll(() => crew.engine.asked.find(([request]) => request === "inf:cards:act")?.[4]).toMatchObject({ images: [{ name: SHELF.name, data: PNG.toString("base64") }] });
  });
});

test("a refused send keeps the files; where nobody reads words, or the card is another agent's, none are offered", async ({ page }) => {
  await withCard(
    page,
    async (crew) => {
      const { card, field } = await openCard(crew);
      crew.engine.answers["inf:cards:reply"] = () => {
        throw new Error("The crewmate is busy.");
      };
      await pick(card, PRICES);
      await field.press("Enter");
      await expect(card.getByRole("alert")).toHaveText("Nothing was sent. The crewmate is busy.");
      await expect(card.getByRole("button", { name: `Take away ${PRICES.name}` })).toBeVisible();
      crew.engine.open = [engineCard({ ...CODES, replies: false, offerId: "9a1c4b88-6e2f-4a05-8c39-1b5f0e9d2a64" })];
      crew.news();
      await expect(card.getByRole("button", { name: "Go with this" })).toBeVisible();
      await expect(field).toHaveCount(0);
      await expect(card.locator("input[type=file]")).toHaveCount(0);
      await brings(card.getByRole("heading", { name: TITLE }), "dragover", ["one.csv"]);
      await expect(card).not.toHaveAttribute("data-over", "true");
    },
  );
});

test("⌘F finds words in the title, the text and the conversation, in reading order, and Esc closes the search alone", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { card, body, field } = await openCard(crew);
    const search = card.getByRole("search");
    const count = search.getByRole("status");
    const words = search.getByRole("textbox", { name: "Find in this card" });
    const here = (root: Locator) => root.evaluate(() => [...(CSS.highlights.get("crew-found-here") ?? [])].map((range) => (range as Range).toString()));
    const log = card.getByRole("log", { name: "Conversation" });
    // From the card's text, whose frame has the keyboard.
    await body.getByRole("radio", { name: "In the basket" }).focus();
    await page.keyboard.press("Meta+f");
    await expect(words).toBeFocused();
    // Across what is bold, and over a line's end in the markup.
    await words.fill("WHERE the CODE goes");
    await expect(count).toHaveText("1 of 1");
    await expect.poll(() => here(body.locator("body"))).toEqual([expect.stringMatching(/^where the\s+code goes$/)]);

    // The first is in what the Owner asked, which unfolds; then the text, a fold in it, and the conversation.
    await words.fill("code");
    await expect(card.getByRole("button", { name: /You asked/ })).toHaveAttribute("aria-expanded", "true");
    const all = Number(/of (\d+)$/.exec((await count.textContent()) ?? "")?.[1]);
    // Title 1, asked 1; body 6; conversation 2.
    expect(all).toBe(10);
    await expect.poll(() => here(card)).toEqual(["code"]);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(count).toHaveText("3 of 10");
    await expect.poll(() => here(card)).toEqual([]);
    await expect.poll(() => here(body.locator("body"))).toEqual(["code"]);
    await expect(body.getByText("Two of five shops")).toBeHidden();
    for (let at = 0; at < 5; at += 1) await page.keyboard.press("Enter");
    await expect(count).toHaveText("8 of 10");
    await expect(body.getByText("Two of five shops")).toBeInViewport();
    await search.getByRole("button", { name: "Next match" }).click();
    await expect.poll(() => here(body.locator("body"))).toEqual([]);
    await expect.poll(() => here(card)).toEqual(["code"]);
    await expect(log.getByText("Is the code seen on a phone?")).toBeInViewport();
    await search.getByRole("button", { name: "Next match" }).click();
    await search.getByRole("button", { name: "Next match" }).click();
    await expect(count).toHaveText("1 of 10");
    await words.press("Shift+Enter");
    await expect(count).toHaveText("10 of 10");
    await words.fill("nowhere at all");
    await expect(count).toHaveText("None");
    await expect(search.getByRole("button", { name: "Next match" })).toBeDisabled();

    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    await expect(card).toBeVisible();
    await expect.poll(() => body.locator("body").evaluate(() => CSS.highlights.get("crew-found")?.size)).toBe(0);
    // With a hidden conversation it comes for the search and goes with it.
    await card.getByRole("button", { name: "Hide the conversation" }).click();
    await field.focus();
    await page.keyboard.press("Meta+f");
    await words.fill("phone");
    await expect(count).toHaveText("1 of 1");
    await expect(log).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(log).toHaveCount(0);
    await expect(field).toBeFocused();
  });
});

test("⌘F stays with what has the keyboard: a session beside the card has its own, and a card that is open takes it from no field", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { card } = await openCard(crew);
    const search = card.getByRole("search");
    const screen = await crew.screen();
    await screen.locator("body").evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Meta+f");
    await expect(search).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    await screen.getByRole("textbox", { name: "Message the Group Leader" }).press("Meta+f");
    await aMoment(page);
    await expect(search).toHaveCount(0);
    await card.getByRole("button", { name: "Open session" }).click();
    const session = screen.getByRole("region", { name: "Session" });
    await expect(session).toBeVisible();
    await session.getByRole("log").first().focus();
    await page.keyboard.press("Meta+f");
    await expect(session.getByRole("textbox", { name: "Find in this session" })).toBeFocused();
    await expect(search).toHaveCount(0);
  });
});

test("a search holds over a new version of the card, and new lines move nothing", async ({ page }) => {
  await withCard(page, async (crew) => {
    const { engine, news } = crew;
    const { card, body } = await openCard(crew);
    const count = card.getByRole("search").getByRole("status");
    await page.keyboard.press("Meta+f");
    await card.getByRole("textbox", { name: "Find in this card" }).fill("basket");
    await expect(count).toHaveText("1 of 2");
    engine.open = [engineCard({ ...CODES, body: CODES.body.replace("<p>The code", "<p>The basket is empty of it. The code"), offerId: "7d1c4b88-6e2f-4a05-8c39-1b5f0e9d2a64" })];
    news();
    await expect(body.getByText("The basket is empty")).toBeVisible();
    await expect(count).toHaveText("1 of 3");
    engine.threads[CODES.id]?.push({ id: 60, who: "crewmate", text: "The basket has it now.", at: Date.now() });
    news("inf:cards:thread", { cardId: CODES.id });
    await expect(count).toHaveText("1 of 4");
  });
});
