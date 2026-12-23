// A crewmate's web page on Crew's screens: the card that hands it to the Owner, the card with a button for a page, and
// the line on the task.

import { expect, type FrameLocator, type Page, type TestInfo, test } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";

import { AT, basketCard, type FakeEngine, GAME, PLAN, SHIPPING, signInCard } from "../src/backend/engine/engineCards.fixture";
import { browserKey } from "../src/engine/browserKeys";
import { GROUP, type OwnCrew, withOwnCrew } from "./support/ownCrew";

const TASK = SHIPPING.id;
const KEY = browserKey(GROUP, TASK);
const LOGIN = "https://shop.example/login";
const ASK = { reason: "The shop needs your account", after: "check the fee in the basket" };
const BESIDE = [{ kind: "browser", key: KEY }];
const THEMES = ["light", "dark"] as const;
const NARROW = 374;

const atWork = (engine: FakeEngine): void => {
  engine.board = [SHIPPING];
  engine.answers["inf:conversation:last-turn"] = () => null;
};

/** The calls of Crew's frames that only the Owner's press may make, in their order. */
function ownersCalls(fake: FakeHost): string[] {
  const calls: string[] = [];
  const { browserModel } = fake as unknown as { browserModel: { dispatch: (...given: unknown[]) => unknown } };
  const dispatch = browserModel.dispatch.bind(browserModel);
  browserModel.dispatch = (...given) => {
    const method = String(given[1]);
    if (method === "browsers.take" || method === "browsers.useSignIn") calls.push(method);
    return dispatch(...given);
  };
  return calls;
}
const asked = ({ engine }: OwnCrew, request: string): unknown[][] => engine.asked.filter(([name]) => name === request).map(([, ...args]) => args);

/** The crewmate stops at a sign-in page, and its card is up. */
async function asksForHelp(crew: OwnCrew, kept?: string): Promise<string> {
  const { session, generation } = await crew.opensPage(TASK, LOGIN, ASK);
  const card = signInCard(session, { generation, ...(kept === undefined ? {} : { kept }) });
  crew.engine.open = [card];
  crew.news();
  return String(card.title);
}
/** The engine takes the card down, as it does once the page is given back or the choice is told. */
function takenDown({ engine, news }: OwnCrew, actionId = "sign-in"): void {
  const [card] = engine.open;
  if (!card) throw new Error("no card is up");
  engine.open = [];
  const label = card.actions.find(({ id }) => id === actionId)?.label ?? "";
  engine.closed.unshift({ id: card.id, at: AT, unheard: false, card, past: { title: card.title, body: card.body, ending: { how: "chose", at: AT, actionId, label, by: "captain" }, answers: [], messages: [] } });
  news();
}
const cardIn = (frame: FrameLocator, title: string) => frame.getByRole("article", { name: title });

async function pictures(page: Page, fake: FakeHost, frame: FrameLocator, info: TestInfo, name: string): Promise<void> {
  const had = fake.theme;
  for (const theme of THEMES) {
    fake.setTheme(theme);
    await expect(frame.locator("html")).toHaveAttribute("data-theme", theme);
    await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
  }
  fake.setTheme(had);
}
/** The first mate's screen as it is, and in a window of 374 px without the list, which would leave the popups no room. */
async function bothWidths(page: Page, fake: FakeHost, screen: FrameLocator, info: TestInfo, name: string): Promise<void> {
  await pictures(page, fake, screen, info, name);
  const wide = page.viewportSize() ?? { width: 1280, height: 880 };
  const list = screen.getByRole("button", { name: "Waiting on you" });
  const listed = (await list.getAttribute("aria-expanded")) === "true";
  if (listed) await list.click();
  await resize(page, fake, { ...wide, width: NARROW });
  await pictures(page, fake, screen, info, `${name}-374`);
  await resize(page, fake, wide);
  if (listed) await list.click();
}
async function resize(page: Page, fake: FakeHost, size: { width: number; height: number }): Promise<void> {
  fake.popupFrameSize = size;
  await page.setViewportSize(size);
  // Pomade places the popups anew in a window of another size; the fake host does on a change of them.
  const held = fake as unknown as { popupModels: Map<object, object>; setPopups: (frame: object, model: object) => void };
  for (const [frame, model] of [...held.popupModels]) held.setPopups(frame, { ...model });
  // Nothing moves any more.
  let last = "";
  await expect(async () => {
    const seen = (await page.screenshot({ animations: "disabled" })).toString("base64");
    const still = seen === last;
    last = seen;
    expect(still).toBe(true);
  }).toPass();
}

test("a card hands its page to the Owner beside it, once, and leaves when they give it back", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake } = crew;
      const calls = ownersCalls(fake);
      const title = await asksForHelp(crew);
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const card = cardIn(screen, title);
      await expect(card.getByText("shop.example · waits for you")).toBeVisible();
      await expect(card.getByRole("button", { name: "Open browser", exact: true })).toHaveCount(0);
      await bothWidths(page, fake, screen, info, "asks");

      await card.getByRole("button", { name: "Open browser and sign in" }).dblclick();
      await expect(card.getByText("shop.example · you have it")).toBeVisible();
      expect(fake.screenPopups(GROUP)).toMatchObject({ main: { kind: "card" }, beside: BESIDE, open: 0 });
      expect(calls).toEqual(["browsers.take"]);
      await bothWidths(page, fake, screen, info, "taken");

      fake.browsers.returnControl(KEY);
      takenDown(crew);
      await expect(card.getByText("You chose Open browser and sign in")).toBeVisible();
      await expect(card.getByText("PAGE")).toHaveCount(0);
      expect(fake.browsers.wakes).toMatchObject([{ event: "returned", after: ASK.after }]);
      expect(asked(crew, "inf:cards:act")).toEqual([]);
    },
    atWork,
  );
});

test("the card's page can be shown again while the Owner has it", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake } = crew;
      const title = await asksForHelp(crew);
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const button = cardIn(screen, title).getByRole("button", { name: "Open browser and sign in" });
      await button.click();
      await expect.poll(() => fake.screenPopups(GROUP).beside).toEqual(BESIDE);
      fake.closePopup({ kind: "browser", key: KEY }, GROUP);
      await expect.poll(() => fake.screenPopups(GROUP).beside).toEqual([]);
      await expect(async () => {
        await button.click();
        expect(fake.screenPopups(GROUP).beside).toEqual(BESIDE);
      }).toPass();
      expect(asked(crew, "inf:cards:act")).toEqual([]);
    },
    atWork,
  );
});

test("what was written goes to the crewmate before the page is handed over", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake, engine } = crew;
      const calls = ownersCalls(fake);
      engine.answers["inf:cards:reply"] = (cardId, text) => {
        expect(calls).toEqual([]);
        return { messages: (engine.threads[String(cardId)] = [{ id: 7, who: "captain", text: String(text), at: Date.now() }]) };
      };
      const title = await asksForHelp(crew);
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const card = cardIn(screen, title);
      const field = card.getByRole("textbox", { name: "Anything to add?" });
      await field.fill("I use the test account");
      await card.getByRole("button", { name: "Open browser and sign in" }).click();
      await expect(card.getByText("shop.example · you have it")).toBeVisible();
      await expect(field).toHaveValue("");
      expect(asked(crew, "inf:cards:reply").map(([, text]) => text)).toEqual(["I use the test account"]);
      expect(calls).toEqual(["browsers.take"]);
    },
    atWork,
  );
});

test("a sign-in kept in Pomade is used for the page, and the crewmate goes on", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake } = crew;
      const calls = ownersCalls(fake);
      const title = await asksForHelp(crew, "shop.example");
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const card = cardIn(screen, title);
      await expect(card.getByRole("button", { name: "Sign in myself" })).toBeVisible();
      await bothWidths(page, fake, screen, info, "kept");
      const use = card.getByRole("button", { name: "Use my shop.example sign-in" });
      await use.dblclick();
      await expect.poll(() => fake.browsers.wakes).toMatchObject([{ event: "returned", saved: true }]);
      await expect.poll(() => fake.screenPopups(GROUP).beside).toEqual(BESIDE);
      expect(calls).toEqual(["browsers.useSignIn"]);
      await expect(use).toBeDisabled();
      await expect(card.getByRole("alert")).toHaveCount(0);
      takenDown(crew, "use-saved-sign-in");
      await expect(card.getByText("You chose Use my shop.example sign-in")).toBeVisible();
      expect(asked(crew, "inf:cards:act")).toEqual([]);
    },
    atWork,
    { signIns: ["shop.example"] },
  );
});

test("a page that is gone: the crewmate hears of the press, and the Owner why there is no page", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake, engine } = crew;
      const calls = ownersCalls(fake);
      const title = await asksForHelp(crew);
      // The engine takes the card down before it answers.
      engine.answers["inf:cards:act"] = () => {
        takenDown(crew);
        return {};
      };
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const card = cardIn(screen, title);
      fake.browsers.stopPage(KEY);
      await expect(card.getByText("shop.example · you stopped it")).toBeVisible();
      await card.getByRole("button", { name: "Open browser and sign in" }).dblclick();
      await expect(card.getByRole("alert")).toHaveText("The page had stopped. The crewmate is told to open it again and to ask you anew.");
      await expect(card.getByText("You chose Open browser and sign in")).toBeVisible();
      await expect(screen.getByText("Nothing waits on you.")).toBeVisible();
      await bothWidths(page, fake, screen, info, "gone");
      expect(calls).toEqual(["browsers.take"]);
      expect(asked(crew, "inf:cards:act").map((args) => args.slice(1, 3))).toEqual([["sign-in", "chrome"]]);
      expect(fake.screenPopups(GROUP).beside).toEqual([]);
    },
    atWork,
  );
});

test("nothing in a card's body hands the page over", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake, engine } = crew;
      const calls = ownersCalls(fake);
      const title = await asksForHelp(crew);
      const [card] = engine.open;
      if (!card) throw new Error("no card is up");
      const forged = `for (const type of ["act", "press", "answer", "acted"]) parent.postMessage({ crewCard: { type, id: "sign-in", button: "sign-in" } }, "*")`;
      engine.open = [{ ...card, body: `<p>The shop needs you.</p><button id="sign-in" data-action="sign-in" onclick='${forged}'>Open browser and sign in</button>` }];
      crew.news();
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const shown = cardIn(screen, title);
      const inBody = shown.frameLocator("iframe").getByText("Open browser and sign in");
      await inBody.click();
      await inBody.press("Enter").catch(() => undefined);
      await expect(shown.getByText("shop.example · waits for you")).toBeVisible();
      expect(calls).toEqual([]);
      expect(asked(crew, "inf:cards:act")).toEqual([]);
      expect(fake.screenPopups(GROUP).beside).toEqual([]);
      // The card's own button does.
      await shown.getByRole("button", { name: "Open browser and sign in" }).click();
      await expect.poll(() => calls).toEqual(["browsers.take"]);
    },
    atWork,
  );
});

test("from a card's own tab the page opens as a tab", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake, panel, tab } = crew;
      const title = await asksForHelp(crew);
      await panel.getByText(title).click();
      const card = cardIn(tab, title);
      await expect(card.getByText("shop.example · waits for you")).toBeVisible();
      await pictures(page, fake, tab, info, "tab");
      const width = (await card.boundingBox())?.width ?? 0;
      const window = page.viewportSize() ?? { width: 1280, height: 880 };
      const frame = await page.locator('[data-testid^="tab-frame-"]:visible').boundingBox();
      await page.setViewportSize({ ...window, width: window.width - Math.round(frame?.width ?? 0) + NARROW });
      await expect.poll(async () => (await card.boundingBox())?.width ?? 0).toBeLessThan(width);
      await pictures(page, fake, tab, info, "tab-374");
      await page.setViewportSize(window);
      await card.getByRole("button", { name: "Open browser and sign in" }).click();
      await expect.poll(() => fake.browsers.tabs).toEqual([{ key: KEY, projectId: "p-shop" }]);
      expect(fake.browsers.facts).toMatchObject([{ control: "user" }]);
      expect(asked(crew, "inf:cards:act")).toEqual([]);
    },
    atWork,
  );
});

test("a card's button opens its task's page and answers nothing", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake, engine, panel, tab } = crew;
      const { session } = await crew.opensPage(TASK, "https://shop.example/basket");
      const basket = basketCard(session);
      engine.open = [basket];
      crew.news();
      const title = String(basket.title);
      await panel.getByText(title).click();
      await cardIn(tab, title).getByRole("button", { name: "View basket" }).click();
      await expect.poll(() => fake.browsers.tabs).toEqual([{ key: KEY, projectId: "p-shop" }]);

      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const card = cardIn(screen, title);
      await expect(card.getByText("shop.example")).toBeVisible();
      await card.getByRole("button", { name: "View basket" }).click();
      await expect.poll(() => fake.screenPopups(GROUP).beside).toEqual(BESIDE);
      await bothWidths(page, fake, screen, info, "task-page");
      expect(fake.browsers.facts[0]).not.toHaveProperty("control");
      await expect(card.getByRole("button", { name: "Got it" })).toBeEnabled();
      expect([...asked(crew, "inf:cards:act"), ...asked(crew, "inf:cards:note-done")]).toEqual([]);

      fake.closePopup({ kind: "browser", key: KEY }, GROUP);
      await crew.closesPage(TASK);
      await expect(card.getByText("This card’s page has stopped")).toBeVisible();
      await card.getByRole("button", { name: "View basket" }).click();
      await expect(card.getByRole("alert")).toHaveText("The page is not there any more.");
    },
    atWork,
  );
});

test("a card's button shows a page of the project as its file", async ({ page }, info) => {
  const FILE = "Projects/shop/game/index.html";
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake, engine, panel, tab } = crew;
      fake.writeFile(FILE, "<h1>Play</h1>");
      const title = String(GAME.title);
      await panel.getByText(title).click();
      await cardIn(tab, title).getByRole("button", { name: "Play" }).click();
      await expect.poll(() => fake.openedTabs.at(-1)).toMatchObject({ kind: "file", path: FILE, projectId: "p-shop" });

      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      const card = cardIn(screen, title);
      await expect(card.getByText("game/index.html")).toBeVisible();
      await bothWidths(page, fake, screen, info, "file");
      await card.getByRole("button", { name: "Play" }).click();
      await expect.poll(() => fake.screenPopups(GROUP).beside).toEqual([{ kind: "file", path: FILE }]);
      fake.closePopup({ kind: "file", path: FILE }, GROUP);

      engine.answers["inf:cards:open-page"] = () => ({ refusal: "There is no game/index.html in the project folder yet." });
      await expect(async () => {
        await card.getByRole("button", { name: "Play" }).click();
        await expect(card.getByRole("alert")).toHaveText("There is no game/index.html in the project folder yet.", { timeout: 300 });
      }).toPass();
      await bothWidths(page, fake, screen, info, "file-missing");
      await expect(card.getByRole("button", { name: "Got it" })).toBeEnabled();
      expect([...asked(crew, "inf:cards:act"), ...asked(crew, "inf:cards:note-done")]).toEqual([]);
    },
    (engine, workspace) => {
      atWork(engine);
      engine.open = [GAME, PLAN];
      engine.answers["inf:cards:open-page"] = () => ({ file: `${workspace}/${FILE}` });
    },
  );
});

test("the task says which page it has open, as it changes, and shows it", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake } = crew;
      const screen = await crew.screen();
      await screen.getByRole("button", { name: /^Shipping/ }).click();
      const popup = screen.getByRole("region", { name: "Task: SHOP-9" });
      await expect(popup.getByText("Difficulty")).toBeVisible();
      await expect(popup.getByText("Page", { exact: true })).toHaveCount(0);

      await crew.opensPage(TASK, LOGIN);
      const line = popup.getByRole("button", { name: /^shop\.example/ });
      await expect(line).toBeVisible();
      await crew.opensPage(TASK, LOGIN, ASK);
      await expect(line).toHaveText("shop.example · waits for you");
      await line.scrollIntoViewIfNeeded();
      await bothWidths(page, fake, screen, info, "task");
      await line.click();
      await expect.poll(() => fake.screenPopups(GROUP).beside).toEqual(BESIDE);
      // To look at it is not to take it.
      expect(fake.browsers.facts).toMatchObject([{ control: "waiting" }]);
      await line.scrollIntoViewIfNeeded();
      await bothWidths(page, fake, screen, info, "task-beside");

      fake.browsers.stopPage(KEY);
      await expect(line).toHaveText("shop.example · you stopped it");
      await crew.closesPage(TASK);
      await expect(line).toHaveCount(0);
    },
    atWork,
  );
});

test("a narrow window keeps the line and the buttons inside the card and the task", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const { fake } = crew;
      const title = await asksForHelp(crew, "shop.example");
      const screen = await crew.screen();
      await screen.getByRole("button", { name: title }).click();
      await screen.getByRole("button", { name: "Waiting on you" }).click();
      await resize(page, fake, { width: NARROW, height: 880 });
      const card = cardIn(screen, title);
      await expect(card.getByText("shop.example · waits for you")).toBeVisible();
      const [box, button] = [await card.boundingBox(), await card.getByRole("button", { name: "Use my shop.example sign-in" }).boundingBox()];
      expect((button?.x ?? 0) + (button?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0));
      await card.getByRole("button", { name: "SHOP-9" }).click();
      const popup = screen.getByRole("region", { name: "Task: SHOP-9" });
      const line = popup.getByRole("button", { name: /^shop\.example/ });
      await line.scrollIntoViewIfNeeded();
      const [task, link] = [await popup.boundingBox(), await line.boundingBox()];
      expect((link?.x ?? 0) + (link?.width ?? 0)).toBeLessThanOrEqual((task?.x ?? 0) + (task?.width ?? 0));
    },
    atWork,
    { signIns: ["shop.example"] },
  );
});

test("in a Pomade without pages for agents the task has no line", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await screen.getByRole("button", { name: /^Shipping/ }).click();
      const popup = screen.getByRole("region", { name: "Task: SHOP-9" });
      await expect(popup.getByText("Difficulty")).toBeVisible();
      await expect(popup.getByText("Page", { exact: true })).toHaveCount(0);
    },
    atWork,
    false,
  );
});
