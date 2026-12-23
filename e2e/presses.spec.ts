// One press does one thing: a second click, a series of them or a held key never reach what the first press brought up.
// The pointer and the keys go at the pace of a hand.

import { expect, type FrameLocator, type Locator, type Page, test as base } from "@playwright/test";

import { type MateStage, withMateStage } from "./support/mateStage";
import { aMoment } from "./support/pace";
import { type CrewWindow, DECISION, withCrewWindow } from "./support/window";

const test = base.extend<{ stage: MateStage; cutOff: MateStage; crew: CrewWindow }>({
  stage: async ({ page }, use) => withMateStage(page, {}, use),
  cutOff: async ({ page }, use) => withMateStage(page, { restarted: true }, use),
  crew: async ({ page }, use) => withCrewWindow(page, use),
});

/** The system's pace of a double-click, and of clicks as fast as they go. */
const DOUBLE_MS = 250;
const FAST_MS = 120;
const REPEAT_MS = 40;

const inList = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name });
const card = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("article", { name });
const waiting = (screen: FrameLocator): Locator => screen.getByRole("button", { name: /^Waiting on you/ });

async function middleOf(button: Locator): Promise<{ x: number; y: number }> {
  const box = await button.boundingBox();
  if (!box) throw new Error("it is not on the screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Clicks as a mouse does: each one tells how many went before it, unless `counted` is off, as after a slow system's pace. */
async function clicks(page: Page, { x, y }: { x: number; y: number }, count: number, ms: number, counted = true): Promise<void> {
  await page.mouse.move(x, y);
  for (let nth = 1; nth <= count; nth += 1) {
    if (nth > 1) await aMoment(page, ms);
    await page.mouse.down({ clickCount: counted ? nth : 1 });
    await page.mouse.up({ clickCount: counted ? nth : 1 });
  }
}

const LIMITS = /How should the roster page/;
const RETRY = /Runner retries/;

/** The card before the merge card, open and ready to answer, and where on both a press answers. */
async function beforeMerge({ page, screen }: MateStage): Promise<{ x: number; y: number }> {
  await inList(screen, RETRY).click();
  const merge = await card(screen, RETRY).getByRole("button", { name: "Merge" }).boundingBox();
  await inList(screen, LIMITS).click();
  await card(screen, LIMITS).frameLocator("iframe").getByRole("radio", { name: /A number/ }).check();
  const at = await middleOf(card(screen, LIMITS).getByRole("button", { name: "Choose" }));
  // The next card's button is under the pointer: else nothing is proved.
  expect(merge && at.x > merge.x && at.x < merge.x + merge.width && at.y > merge.y && at.y < merge.y + merge.height).toBe(true);
  await expect(waiting(screen)).toHaveText("Waiting on you4");
  await aMoment(page);
  return at;
}

for (const [what, count, ms, counted] of [
  ["a double-click", 2, DOUBLE_MS, true],
  ["two clicks that no system counts as one", 2, DOUBLE_MS, false],
  ["a second click half a second later", 2, 520, false],
  ["fast clicks for two seconds", 17, FAST_MS, false],
] as const) {
  test(`${what} on an answer leaves the next card alone, and a press that is meant answers it`, async ({ stage }) => {
    const { page, screen } = stage;
    const at = await beforeMerge(stage);
    await clicks(page, at, count, ms, counted);
    const next = card(screen, RETRY);
    await expect(next).toBeVisible();
    await aMoment(page);
    await expect(next.getByRole("button", { name: "Merge" })).toBeEnabled();
    await expect(waiting(screen)).toHaveText("Waiting on you3");
    await clicks(page, at, 1, 0);
    await expect(waiting(screen)).toHaveText("Waiting on you2");
  });
}

test("a double-click selects a word of a text, and nothing of the card that its first press brought up", async ({ stage }) => {
  const { page, screen } = stage;
  const selected = () => screen.locator("html").evaluate(() => getSelection()?.toString().trim());
  const next = card(screen, /Follow-up filed/);
  await inList(screen, /Which columns/).click();
  const answer = await card(screen, /Which columns/).getByRole("button", { name: "Keep three" }).boundingBox();
  // On this answer, and left of the only one that the next card has.
  const at = { x: (answer?.x ?? 0) + 8, y: (answer?.y ?? 0) + 14 };
  await aMoment(page);
  await clicks(page, at, 2, DOUBLE_MS);
  await expect(next).toBeVisible();
  expect((await next.getByRole("button", { name: "Got it" }).boundingBox())?.x).toBeGreaterThan(at.x);
  expect(await selected()).toBe("");
  await aMoment(page);
  const title = await next.getByRole("heading", { name: /Follow-up filed/ }).boundingBox();
  await clicks(page, { x: (title?.x ?? 0) + 82, y: (title?.y ?? 0) + 10 }, 2, DOUBLE_MS);
  expect(await selected()).toBe("filed");
});

test("the next card takes no press in its first moment wherever it is, and nor does its body", async ({ stage }) => {
  const { page, screen } = stage;
  await clicks(page, await beforeMerge(stage), 1, 0);
  const next = card(screen, RETRY);
  await expect(next.locator("iframe")).toHaveCSS("pointer-events", "none");
  await next.getByRole("button", { name: "RUN-8 · Pm-Runner" }).click();
  await next.getByRole("button", { name: "Merge" }).click();
  await aMoment(page);
  await expect(next.getByRole("button", { name: "Merge" })).toBeEnabled();
  await expect(next.locator("iframe")).toHaveCSS("pointer-events", "auto");
  await next.getByRole("button", { name: "RUN-8 · Pm-Runner" }).click();
  await expect(screen.getByRole("region", { name: "Task: RUN-8 · Pm-Runner" })).toBeVisible();
});

for (const [name, key] of [
  ["Enter", "Enter"],
  ["Space", " "],
] as const) {
  test(`${name} held on an answer, and tapped again and again, answers one card`, async ({ stage }) => {
    const { page, screen } = stage;
    await beforeMerge(stage);
    await card(screen, LIMITS).getByRole("button", { name: "Choose" }).focus();
    await page.keyboard.press(key);
    const merge = card(screen, RETRY).getByRole("button", { name: "Merge" });
    // The worst case: the keyboard is on the next card's answer as soon as that is there.
    await merge.focus();
    for (let nth = 0; nth < 25; nth += 1) {
      await page.keyboard.down(key);
      await aMoment(page, REPEAT_MS);
    }
    await page.keyboard.up(key);
    for (let nth = 0; nth < 5; nth += 1) {
      await aMoment(page, FAST_MS);
      await page.keyboard.press(key);
    }
    await aMoment(page);
    await expect(waiting(screen)).toHaveText("Waiting on you3");
    await expect(merge).toBeEnabled();
    await page.keyboard.press(key);
    await expect(waiting(screen)).toHaveText("Waiting on you2");
  });
}

test("a new version of the card in front of the Owner takes no press at once", async ({ crew }) => {
  const id = await crew.put(DECISION.map((part) => (part.startsWith("<p>") ? "<p>The old question.</p>" : part)));
  await crew.panel.getByRole("button", { name: /flour supplier/ }).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  const tab = crew.tab();
  const ask = tab.getByRole("button", { name: "Ask both again" });
  await ask.focus();
  await aMoment(crew.page);
  await crew.put(DECISION.map((part) => (part.startsWith("<p>") ? "<p>Another question.</p>" : part)));
  await expect(tab.frameLocator("iframe").getByText("Another question.")).toBeVisible();
  await crew.page.keyboard.press("Enter");
  await ask.click();
  await aMoment(crew.page);
  expect(await crew.saved(id)).toMatchObject({ revision: 2, state: "open" });
  await ask.click();
  await expect.poll(async () => (await crew.saved(id)).state).toBe("answered");
});

test("a double-click does what one click does: Continue all, Stop and its question, a crewmate, the list", async ({ cutOff: { page, screen, asked } }) => {
  const twice = async (button: Locator) => clicks(page, await middleOf(button), 2, DOUBLE_MS);
  await twice(screen.getByRole("button", { name: "Continue all" }));
  await expect(screen.getByRole("region", { name: "Cut off" })).toHaveCount(0);
  expect(asked.map(({ method }) => method)).toEqual(["tasks.continueAll"]);
  await expect(screen.getByRole("region", { name: /^Task: / })).toHaveCount(0);

  await twice(screen.getByRole("list", { name: "Crew" }).getByRole("button", { name: /^Comments on a card/ }));
  const task = screen.getByRole("region", { name: "Task: CREW-12 · Pm-Crew" });
  await twice(task.getByRole("button", { name: "Stop", exact: true }));
  await expect(task.getByText("Stop CREW-12 now?")).toBeVisible();
  await twice(task.getByRole("button", { name: "Stop", exact: true }));
  await expect(task.getByText("Stopped by you")).toBeVisible();
  expect(asked.map(({ method }) => method)).toEqual(["tasks.continueAll", "tasks.stop"]);
  await expect(page.getByRole("region", { name: /^Terminal / })).toHaveCount(0);

  await twice(inList(screen, /Which columns/));
  await expect(card(screen, /Which columns/)).toBeVisible();
  // Going through the cards is pressing many times in a row.
  await expect(screen.getByText("3 / 4")).toBeVisible();
  await clicks(page, await middleOf(screen.getByRole("button", { name: "Next card" })), 2, DOUBLE_MS);
  await expect(screen.getByText("1 / 4")).toBeVisible();
});
