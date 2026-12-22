// The icon of a crewmate's project in its ring, on the stage and on its task card.

import { type BrowserContext, expect, type FrameLocator, type Locator, type Page, test as base } from "@playwright/test";
import type { ProjectIcon } from "pomade-kit/protocol";

import { type MateStage, withMateStage } from "./support/mateStage";

const EMOJI: ProjectIcon = { kind: "emoji", text: "🚀" };
const markOf = (path: string): ProjectIcon => ({
  kind: "picture",
  tint: true,
  url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`)}`,
});
const MARK = markOf('<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 9l3 3-3 3M13 15h3"/>');

/** A picture as Pomade sends one the Owner chose: a square of 128 px. */
async function picture(context: BrowserContext): Promise<ProjectIcon> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 128, height: 128 });
  await page.setContent('<body style="margin:0;height:128px;background:linear-gradient(135deg,#f59e0b,#db2777)"><div style="position:absolute;inset:32px;border-radius:50%;background:#fff"></div>');
  const png = await page.screenshot({ scale: "css" });
  await page.close();
  return { kind: "picture", url: `data:image/png;base64,${png.toString("base64")}`, tint: false };
}

const test = base.extend<{ stage: MateStage }>({
  stage: async ({ page, context }, use) => withMateStage(page, { icons: { crew: EMOJI, agents: await picture(context), pomade: MARK } }, use),
});

const crewmate = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("list", { name: "Crew" }).getByRole("button", { name });
/** The ring is the first thing on a crewmate, and holds one sign. */
const ringOf = (of: Locator): Locator => of.locator("[data-colour]").first();
const signOf = (of: Locator): Locator => ringOf(of).locator("> span");

/** How far the sign's middle is from its ring's, and its corners from the ring's inner edge. */
const placeOf = (of: Locator) =>
  ringOf(of).evaluate((ring) => {
    const [a, b] = [ring.getBoundingClientRect(), (ring.querySelector(":scope > span") as HTMLElement).getBoundingClientRect()];
    return { size: [a.width, a.height], off: [b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2].map(Math.abs), sign: [b.width, b.height] };
  });

/** How far the middle of a red emoji's own pixels is from its ring's, which the emoji's box does not tell, and how large they are, in CSS pixels. */
async function redIn(page: Page, of: Locator): Promise<{ off: number[]; size: number[] }> {
  const { x, y } = (await ringOf(of).boundingBox()) ?? { x: 0, y: 0 };
  const png = await page.screenshot({ clip: { x, y, width: 32, height: 32 } });
  return page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const paint = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (!paint) throw new Error("no canvas");
    paint.drawImage(image, 0, 0);
    const { data } = paint.getImageData(0, 0, image.width, image.height);
    const at = Array.from({ length: data.length / 4 }, (_, index) => index).filter((index) => {
      const [red = 0, green = 0, blue = 0] = data.slice(index * 4, index * 4 + 3);
      return red - Math.max(green, blue) > 60;
    });
    const spans = [at.map((index) => index % image.width), at.map((index) => Math.floor(index / image.width))].map((along) => [Math.min(...along), Math.max(...along) + 1] as const);
    const scale = image.width / 32;
    return { off: spans.map(([from, to]) => Math.abs((from + to) / 2 / scale - 16)), size: spans.map(([from, to]) => (to - from) / scale) };
  }, `data:image/png;base64,${png.toString("base64")}`);
}

const ROCKET = /^Comments on a card, Pm-Crew/;
const PICTURE = /^Limits on the roster page, Pm-Agents/;
const TERMINAL = /^Interrupt call for agents, Pomade/;
const NONE = /^Retry a failed job once, Pm-Runner/;

test("each crewmate has its project's icon in its ring, and the letters where none is chosen", async ({ stage: { page, fake, screen } }, info) => {
  await expect(signOf(crewmate(screen, ROCKET))).toHaveText("🚀");
  await expect(signOf(crewmate(screen, PICTURE)).locator("img")).toBeVisible();
  await expect(signOf(crewmate(screen, NONE))).toHaveText("PR");
  // The mark is drawn in the screen's colour, and its picture has loaded under the page's own policy.
  const mark = signOf(crewmate(screen, TERMINAL));
  await expect(mark.locator("img")).toBeHidden();
  for (const each of [mark, signOf(crewmate(screen, PICTURE))]) await expect.poll(() => each.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(mark).toHaveCSS("mask-image", /^url\("data:image\/svg\+xml,/);
  for (const theme of ["light", "dark"] as const) {
    fake.setTheme(theme);
    await expect(screen.locator("html")).toHaveAttribute("data-theme", theme);
    expect(await mark.evaluate((element) => getComputedStyle(element).backgroundColor === getComputedStyle(element).color)).toBe(true);
    await page.screenshot({ path: info.outputPath(`${theme}.png`) });
  }
  for (const name of [ROCKET, PICTURE, TERMINAL, NONE]) {
    const { size, off, sign } = await placeOf(crewmate(screen, name));
    expect(size, String(name)).toEqual([32, 32]);
    expect(Math.max(...off), String(name)).toBeLessThanOrEqual(0.5);
    // Inside the ring's 28 px.
    expect(Math.max(...sign), String(name)).toBeLessThan(24);
  }

  for (const [name, text] of [[ROCKET, "🚀"], [NONE, "PR"], [PICTURE, ""], [TERMINAL, ""]] as const) {
    await crewmate(screen, name).click();
    const card = screen.getByRole("region", { name: /^Task: / });
    await expect(signOf(card)).toHaveText(text);
    await expect(signOf(card).locator("img")).toHaveCount(text === "" ? 1 : 0);
    await screen.getByRole("button", { name: "Clear" }).click();
    await expect(card).toBeHidden();
  }
});

test("a new icon shows at once, and one taken away or that does not load gives way to the letters", async ({ stage: { fake, screen } }) => {
  await expect(signOf(crewmate(screen, NONE))).toHaveText("PR");
  fake.updateProject("runner", { icon: { kind: "emoji", text: "🐢" } });
  await expect(signOf(crewmate(screen, NONE))).toHaveText("🐢");
  fake.updateProject("runner", { icon: MARK });
  await expect(signOf(crewmate(screen, NONE)).locator("img")).toHaveCount(1);
  for (const tint of [true, false]) {
    fake.updateProject("runner", { icon: { kind: "picture", url: `data:image/png;base64,${tint ? "AAAA" : "BBBB"}`, tint } });
    await expect(signOf(crewmate(screen, NONE))).toHaveText("PR");
  }
  fake.updateProject("runner", { icon: EMOJI });
  await expect(signOf(crewmate(screen, NONE))).toHaveText("🚀");
  fake.updateProject("runner", { icon: null });
  await expect(signOf(crewmate(screen, NONE))).toHaveText("PR");
  await expect(signOf(crewmate(screen, ROCKET))).toHaveText("🚀");
});

// macOS draws an emoji otherwise on a screen of 1x than on one of 2x.
for (const deviceScaleFactor of [1, 2]) {
  test.describe(`on a screen of ${deviceScaleFactor}x`, () => {
    test.use({ deviceScaleFactor });

    test("what an emoji draws stands in the middle of the ring", async ({ stage: { page, fake, screen } }) => {
      // A full square, in a blue ring.
      fake.updateProject("pomade", { icon: { kind: "emoji", text: "🟥" } });
      await expect(signOf(crewmate(screen, TERMINAL))).toHaveText("🟥");
      const { off, size } = await redIn(page, crewmate(screen, TERMINAL));
      expect(Math.max(...off)).toBeLessThanOrEqual(0.5);
      expect(Math.min(...size)).toBeGreaterThanOrEqual(15);
      expect(Math.max(...size)).toBeLessThanOrEqual(18);
    });
  });
}
