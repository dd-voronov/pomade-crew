// An open card in the first mate's popup, to the pixel: how the foot's buttons stand in a column and beside a terminal,
// and the outline of a part in comment mode.

import { expect, type FrameLocator, type Locator, type Page, test as base } from "@playwright/test";

import { type CardSketch, type MateStage, withMateStage } from "./support/mateStage";
import { aMoment } from "./support/pace";

/** What a button shows after its words. */
const KEY = /⌘\d$/;

const BODY = "<p>The first words.</p><h3>What it touches</h3><ul><li>The roster page.</li></ul><p>The last words.</p>";
const MERGE_BODY = `<h3>Why</h3><p>It was asked for.</p><h3>What changed</h3><ul><li>The roster page.</li></ul><h3>Before</h3><p>Nothing.</p><h3>After</h3><p data-inf-no-picture>A table.</p>
<h3>What I checked</h3><ul><li>The tests pass.</li></ul><details><summary>How to take it back</summary><p>Revert the merge.</p></details>`;
const low = { level: "low" as const, why: "Small." };
const sketch = (params: CardSketch["params"]): CardSketch => ({ key: "CREW-13", projectId: "crew", time: Date.now(), params });
const more: CardSketch[] = [
  sketch({ id: "note", title: "What I found", body: BODY }),
  sketch({ id: "merge", title: "Merge the table", body: MERGE_BODY, actions: [{ id: "merge", label: "Merge", default: true, effect: { kind: "merge", after: "close" } }], risk: { blast: low, behavior: low, undo: low, evidence: low, sensitivity: low, novelty: low, deps: low }, required_actions: [] }),
  sketch({ id: "weeks", title: "Which week first?", body: BODY, actions: [{ id: "this", label: "This week" }, { id: "next", label: "Next week", default: true }] }),
  sketch({ id: "both", title: "Change the page?", body: BODY, actions: [{ id: "leave", label: "Leave as it is" }, { id: "first", label: "Change the first only" }, { id: "all", label: "Change both", default: true }] }),
];

const test = base.extend<{ stage: MateStage }>({ stage: async ({ page }, use) => withMateStage(page, { more }, use) });

/** What Pomade draws is drawn anew with each change, and has no box in between. */
const boxOf = async (locator: Locator) => {
  let box = await locator.boundingBox();
  await expect(async () => expect((box ??= await locator.boundingBox())).not.toBeNull()).toPass();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
};
const open = async (page: Page, screen: FrameLocator, title: string): Promise<Locator> => {
  await screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: title }).click();
  await aMoment(page);
  return screen.getByRole("article", { name: title });
};
async function pointAt(page: Page, card: Locator, words: string): Promise<void> {
  const { x, y, height } = await boxOf(card.frameLocator("iframe").getByText(words));
  await page.mouse.move(x + 20, y + height / 2, { steps: 4 });
}
async function comment(page: Page, card: Locator, words: string): Promise<void> {
  await card.getByRole("button", { name: "Comment", exact: true }).click();
  await pointAt(page, card, words);
  await page.mouse.down();
  await page.mouse.up();
  await card.getByRole("textbox", { name: "Your comment" }).fill("Say when.");
  await page.keyboard.press("Enter");
}

/** The foot's buttons line by line, each in the order it is read; they end at the field's right edge and none leaves it. */
async function linesOf(card: Locator): Promise<string[]> {
  const foot = card.locator("footer");
  const field = await boxOf(foot.getByRole("textbox"));
  const lines = new Map<number, { words: string[]; right: number }>();
  for (const button of await foot.locator("textarea ~ div").getByRole("button").all()) {
    const { x, y, width } = await boxOf(button);
    expect(x).toBeGreaterThanOrEqual(field.x - 0.5);
    const { words, right } = lines.get(y) ?? { words: [], right: -Infinity };
    // The keyboard goes through them as they stand.
    expect(x).toBeGreaterThan(right);
    lines.set(y, { words: [...words, ((await button.textContent()) ?? "").replace(KEY, "")], right: x + width });
  }
  for (const { right } of lines.values()) expect(right).toBeCloseTo(field.x + field.width, 0);
  return [...lines.values()].map(({ words }) => words.join(" | "));
}

for (const { title, words, alone, column, beside } of [
  { title: "What I found", words: "The first words.", alone: ["Got it | Chat"], column: ["Got it | Send 1 comment"], beside: ["Got it | Send 1 comment"] },
  { title: "Merge the table", words: "It was asked for.", alone: ["Discard | Merge the branch | Chat"], column: ["Merge the branch", "Discard | Send 1 comment"], beside: ["Merge the branch", "Discard | Send 1 comment"] },
  { title: "Which week first?", words: "The first words.", alone: ["Decline | This week | Next week | Chat"], column: ["This week | Next week", "Decline | Send 1 comment"], beside: ["This week | Next week", "Decline | Send 1 comment"] },
  { title: "Change the page?", words: "The first words.", alone: ["Leave as it is | Change the first only | Change both", "Decline | Chat"], column: ["Leave as it is", "Change the first only | Change both", "Decline | Send 1 comment"], beside: ["Leave as it is", "Change the first only", "Change both", "Decline | Send 1 comment"] },
]) {
  test(`the buttons under "${title}" stay together where one line has no room for them`, async ({ stage: { page, screen } }) => {
    const card = await open(page, screen, title);
    expect(await linesOf(card)).toEqual(alone);
    await comment(page, card, words);
    await expect.poll(() => linesOf(card)).toEqual(column);
  });

  test.describe(() => {
    test.use({ viewport: { width: 940, height: 790 } });

    test(`the buttons under "${title}" stay together beside a terminal, in as little room as a popup has`, async ({ stage: { page, screen } }) => {
      const card = await open(page, screen, title);
      await card.getByRole("button", { name: "Open terminal" }).click();
      const divider = page.getByRole("separator");
      await expect(divider).toBeVisible();
      // Where it stands once the terminal has its place.
      await aMoment(page);
      const { x, y } = await boxOf(divider);
      await page.mouse.move(x + 5, y + 100);
      await page.mouse.down();
      await page.mouse.move(x - 600, y + 100, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => (await boxOf(card)).width).toBe(320);
      await aMoment(page);
      await comment(page, card, words);
      await expect.poll(() => linesOf(card)).toEqual(beside);
    });
  });
}

test("the outline of a part has 2 px around its words, and is whole at the edge of the card's text", async ({ stage: { page, screen } }) => {
  const card = await open(page, screen, "What I found");
  const first = card.frameLocator("iframe").getByText("The first words.");
  // The outline is in a closed shadow root: what is seen of it is its pixels.
  const lined = async (): Promise<boolean[]> => {
    const { x, y, width, height } = await boxOf(first);
    const around = { x: Math.round(x) - 6, y: Math.round(y) - 6, width: Math.round(width) + 12, height: Math.round(height) + 12 };
    const picture = (await page.screenshot({ clip: around })).toString("base64");
    return page.evaluate(
      async ([data, w, h]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const pen = new OffscreenCanvas(w, h).getContext("2d");
        if (!pen) throw new Error("no canvas");
        pen.drawImage(image, 0, 0);
        const isLine = (px: number, py: number): boolean => {
          const [r = 0, g = 0, b = 0] = pen.getImageData(px, py, 1, 1).data;
          return b - r > 100 && g > 150;
        };
        // From 6 px out to the part's edge, at the middle of each side.
        const steps = [0, 1, 2, 3, 4, 5];
        const [midX, midY] = [Math.floor(w * 0.75), Math.floor(h / 2)];
        return [
          ...steps.map((at) => isLine(at, midY)),
          ...steps.map((at) => isLine(w - 1 - at, midY)),
          ...steps.map((at) => isLine(midX, at)),
          ...steps.map((at) => isLine(midX, h - 1 - at)),
        ];
      },
      [picture, around.width, around.height] as const,
    );
  };
  await card.getByRole("button", { name: "Comment", exact: true }).click();
  await pointAt(page, card, "The first words.");
  // 1 px of line, then 2 px of space.
  const hovered = [false, false, false, true, false, false];
  await expect.poll(lined).toEqual([...hovered, ...hovered, ...hovered, ...hovered]);
  await page.mouse.down();
  await page.mouse.up();
  await card.getByRole("textbox", { name: "Your comment" }).waitFor();
  // The one that is picked has 2 px of line.
  await expect.poll(async () => (await lined()).slice(0, 6)).toEqual([false, false, true, true, false, false]);
});
