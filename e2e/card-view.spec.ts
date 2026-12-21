// The side panel and the card in its tab, as the user has them: Crew's real frames and backend in the kit's
// window, the cards put up by the command and changed in their files.

import { expect, type Locator, test as base } from "@playwright/test";
import { answerCard, type CardChange, type SavedCard, withdrawCard } from "pomade-kit/cards";

import { AGENT } from "./support/crew";
import { type CrewWindow, DECISION, MERGE, NOTE, withCrewWindow, withFile } from "./support/window";

const test = base.extend<{ crew: CrewWindow }>({
  crew: async ({ page }, use) => withCrewWindow(page, use),
});

const changed = (change: CardChange): SavedCard => {
  if (!change.ok) throw new Error(change.message);
  return change.saved;
};
const row = (crew: CrewWindow, name: RegExp): Locator => crew.panel.getByRole("button", { name });
const bodyOf = (crew: CrewWindow) => crew.tab().frameLocator("article iframe");
/** An element's box in the window, whatever frames it is in. */
const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error("not on the screen");
  return box;
};
const openCard = async (crew: CrewWindow, name: RegExp): Promise<Locator> => {
  await row(crew, name).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  return crew.tab().getByRole("article", { name });
};

test("the panel lists every kind and state in order, badges the icon and follows the project", async ({ crew }) => {
  await expect(crew.panel.getByText("No cards are waiting on you.")).toBeVisible();
  expect(crew.fake.badges.crew).toBeUndefined();

  const answered = await crew.put(["--id", "restock", "--title", "What do we restock?", ...DECISION.slice(4)]);
  await crew.rewrite(answered, (saved) => changed(answerCard(saved, { button: "go", revision: 1, at: Date.now() })));
  const withdrawn = await crew.put(["--id", "hours", "--title", "Keep the banner?", ...DECISION.slice(4)]);
  await crew.rewrite(withdrawn, (saved) => changed(withdrawCard(saved, { at: Date.now() })));
  await crew.put(NOTE);
  await crew.put(DECISION);
  await crew.put(MERGE);
  await crew.writeCardFile("card-shelf-half.card.json", "{");
  await crew.writeCardFile("card-shelf-late.card.json", '{"format":2}');

  const rows = crew.panel.getByRole("listitem");
  await expect(rows).toContainText([/^MergeMerge the order form rewriteQuiz timer/, /^DecisionWhich flour supplier/, /^NoteThe new storefront/, /^Unreadable card filecard-shelf-half/, /^Written by a newer Crewcard-shelf-late/]);
  await expect(crew.panel.getByRole("img", { name: "Unread" })).toHaveCount(3);
  await expect.poll(() => crew.fake.badges.crew).toEqual({ count: 5, urgent: true });
  await crew.panel.getByRole("button", { name: "Answered 2" }).click();
  await expect(rows).toHaveCount(7);
  await expect(rows.nth(5)).toContainText("Withdrawn · Quiz timer");
  await expect(rows.nth(6)).toContainText("What do we restock?");

  crew.fake.setActiveProject("bakery");
  await expect(crew.panel.getByText("No cards are waiting on you.")).toBeVisible();
  await expect.poll(() => crew.fake.badges.crew).toBeUndefined();
  crew.fake.setActiveProject(AGENT.projectId);
  await expect(rows).toHaveCount(7);
  await expect.poll(() => crew.fake.badges.crew).toEqual({ count: 5, urgent: true });
});

test("a row opens its card in the project's one tab, lights up and is read; a revision is unread again", async ({ crew, page }) => {
  await page.getByTestId("strip-crew").click();
  await expect(page.frameLocator('[data-testid="tab-frame-app-tab-1"]').getByRole("heading", { name: "Pick a card in the side panel" })).toBeVisible();
  const note = await crew.put(NOTE);
  await crew.put(DECISION);

  await expect(await openCard(crew, /storefront/)).toBeVisible();
  await expect(row(crew, /storefront/)).toHaveAttribute("aria-current", "true");
  await expect(crew.panel.getByRole("img", { name: "Unread" })).toHaveCount(1);
  // The icon's empty tab gives way to the card's, at once and when the icon is pressed again.
  await expect.poll(() => crew.fake.appTabs.map(({ route }) => route)).toEqual([`card/${note}`]);
  await page.getByTestId("strip-crew").click();
  await expect.poll(() => crew.fake.appTabChanges.filter(({ change, tab }) => change === "close" && tab.icon === "crew")).toHaveLength(2);
  expect(crew.fake.appTabs.map(({ route }) => route)).toEqual([`card/${note}`]);
  await expect(crew.tab().getByRole("article", { name: /storefront/ })).toBeVisible();

  await expect(await openCard(crew, /flour supplier/)).toBeVisible();
  await expect(row(crew, /flour supplier/)).toHaveAttribute("aria-current", "true");
  await expect(row(crew, /storefront/)).not.toHaveAttribute("aria-current");
  await expect(crew.panel.getByRole("img", { name: "Unread" })).toHaveCount(0);
  expect(crew.fake.appTabs).toHaveLength(1);

  await crew.put([...NOTE.slice(0, 4), "--body", "<p>It is live in the shop too.</p>"]);
  await expect(crew.panel.getByRole("img", { name: "Unread" })).toHaveCount(1);

  await page.getByTestId(`close-tab-${crew.fake.appTabs[0]?.tabId}`).click();
  await expect(row(crew, /flour supplier/)).not.toHaveAttribute("aria-current");
});

test("a merge card shows its risk chart, a dot's note whole, and what follows the merge at the end of its body", async ({ crew }) => {
  const merge = await crew.put(MERGE);
  await crew.rewrite(merge, withFile);
  const card = await openCard(crew, /order form/);
  await expect(card.getByText("Quiz timer · QuizLab")).toBeVisible();
  await expect(card.getByText("report.pdf")).toBeVisible();

  const chart = card.locator("[data-risk-chart]");
  const why = bodyOf(crew).getByText(/A customer saw only/);
  const lines = await why.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Math.max(...[...range.getClientRects()].map(({ right }) => right));
  });
  const frame = await boxOf(card.locator("iframe"));
  expect(frame.x + lines).toBeLessThanOrEqual((await boxOf(chart)).x);

  // Each dot's note stands inside the card, over everything: nothing cuts or covers it.
  const inCard = await boxOf(card);
  for (const dot of await card.locator("[data-risk-dot]").all()) {
    await dot.hover();
    const note = card.getByRole("tooltip");
    await expect(note).toBeVisible();
    const box = await boxOf(note);
    expect(box.width).toBe(236);
    expect(box.x).toBeGreaterThanOrEqual(inCard.x);
    expect(box.y).toBeGreaterThanOrEqual(inCard.y);
    const covered = await note.evaluate((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return [[left + 8, top + 8], [right - 8, top + 8], [left + 8, bottom - 8], [right - 8, bottom - 8]].some(([x = 0, y = 0]) => {
        // The chart lets the pointer through, its notes included.
        element.style.pointerEvents = "auto";
        return !element.contains(document.elementFromPoint(x, y));
      });
    });
    expect(covered).toBe(false);
  }

  const body = card.locator("[data-card-body]");
  const fade = body.locator("+ div");
  await expect(fade).toHaveCSS("opacity", "1");
  await body.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(fade).toHaveCSS("opacity", "0");
  await expect(bodyOf(crew).getByText("After merging, you need to…")).toBeInViewport();
  await expect(bodyOf(crew).getByText("Why only you: It takes your own card")).toBeInViewport();
  await expect(bodyOf(crew).locator("html")).toHaveJSProperty("scrollTop", 0);
});

test("the buttons, the field and the body's questions are drawn and take nothing", async ({ crew }) => {
  await crew.put(DECISION);
  await crew.put(NOTE);
  const card = await openCard(crew, /flour supplier/);
  const buttons = card.locator("footer").getByRole("button");
  await expect(buttons).toHaveText(["Decline", "Ask both again", "Go with these"]);
  for (const button of await buttons.all()) await expect(button).toBeDisabled();
  await expect(card.getByRole("button", { name: "Open agent" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Open agent" })).toHaveAttribute("title", "Crew cannot do this yet");
  await expect(card.getByPlaceholder("Anything to add?")).toBeDisabled();
  await expect(bodyOf(crew).getByRole("radio")).toHaveCount(4);
  for (const option of await bodyOf(crew).getByRole("radio").all()) await expect(option).toBeDisabled();

  await expect((await openCard(crew, /storefront/)).locator("footer").getByRole("button")).toHaveText(["Got it"]);
});

test("an answered and a withdrawn card say what became of them and are read-only", async ({ crew }) => {
  const answered = await crew.put(DECISION);
  const card = await openCard(crew, /flour supplier/);
  await expect(card.getByText(/^You chose/)).toBeHidden();
  // Answered while it is open on the screen.
  const answers = [{ name: "supplier", values: ["grain"], labels: ["Grain & Co"], changed: true }];
  await crew.rewrite(answered, (saved) => changed(answerCard(saved, { button: "go", revision: 1, words: "The 25 kg bags.", answers, at: new Date(2025, 11, 18, 14, 2).getTime() })));
  await expect(card.getByText(/^You chose/)).toHaveText("You chose Go with these");
  await expect(card.getByText("18 Dec 2025")).toHaveAttribute("title", "18 Dec 2025, 14:02");
  await expect(card.getByLabel("Anything to add?")).toHaveValue("The 25 kg bags.");
  await expect(bodyOf(crew).getByRole("radio", { name: /Grain/ })).toBeChecked();
  await expect(bodyOf(crew).getByRole("radio", { name: /Grain/ })).toBeDisabled();

  const note = await crew.put(NOTE);
  await crew.rewrite(note, (saved) => changed(withdrawCard(saved, { reason: "It is live.", at: Date.now() })));
  await crew.panel.getByRole("button", { name: /^Answered/ }).click();
  await expect((await openCard(crew, /storefront/)).getByText(/^Withdrawn by/)).toHaveText("Withdrawn by the agent: It is live.");
});

test("a file Crew cannot read opens with its path, the reason and Show in files", async ({ crew }) => {
  await crew.put(NOTE);
  await crew.writeCardFile("card-shelf-half.card.json", "{");
  await crew.writeCardFile("card-shelf-late.card.json", '{"format":2}');
  await row(crew, /Unreadable card file/).click();
  await expect.poll(() => crew.fake.appTabs.length).toBe(1);
  const tab = crew.tab();
  const path = `Apps/pomade-crew/cards/project-${AGENT.projectId}/card-shelf-half.card.json`;
  await expect(tab.getByRole("heading", { name: "This card file can’t be read" })).toBeVisible();
  await expect(tab.getByText(path)).toBeVisible();
  await expect(tab.getByText(/It is not JSON: .*\. The file is left as it is\.$/)).toBeVisible();

  await row(crew, /newer Crew/).click();
  await expect(tab.getByRole("heading", { name: "This card was written by a newer Crew" })).toBeVisible();
  await expect(tab.getByText(/It is in format 2, which a newer version of Crew writes\./)).toBeVisible();

  await row(crew, /Unreadable card file/).click();
  crew.fake.writeFile(path, "{");
  await tab.getByRole("button", { name: "Show in files" }).click();
  await expect.poll(() => crew.fake.reveals.map((reveal) => reveal.path)).toEqual([path]);
});

test("a body's scripts, addresses and forms reach nothing", async ({ crew, page }) => {
  const away = "http://away.test";
  const asked: string[] = [];
  // What leaves the page for the network; a request the policy stops never comes here.
  await page.route(`${away}/**`, async (route) => {
    asked.push(route.request().url());
    await route.fulfill({ body: "" });
  });
  const note = await crew.put(NOTE);
  const steal = `parent.document.title = "stolen"; document.body.dataset.ran = "yes"; fetch("${away}/fetch")`;
  await crew.rewrite(note, (saved) => ({
    ...saved,
    card: {
      ...saved.card,
      body: `<p>Flour.</p><script>${steal}</script><img src="${away}/picture.png" onerror='${steal}' alt="x"><style>@import url("${away}/style.css"); p { background: url("${away}/back.png") }</style>
<iframe src="${away}/frame"></iframe><a href="${away}/link">The shop</a><a href="${away}/link" target="_blank">A new window</a><svg width="80" height="20"><a xlink:href="${away}/drawn"><text y="14">Drawn link</text></a></svg><form action="${away}/form"><button>Send</button></form><meta http-equiv="refresh" content="0;url=${away}/refresh">`,
    },
  }));
  const card = await openCard(crew, /storefront/);
  const body = bodyOf(crew);
  await body.getByText("The shop").click();
  await body.getByText("A new window").click();
  await body.getByText("Drawn link").click();
  await expect(card.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts");
  await expect(card.getByText("Crew shows them still.")).toBeVisible();
  // Long enough for a refresh of no seconds to have gone.
  await expect(async () => {
    expect(await body.locator("body").evaluate(() => performance.now())).toBeGreaterThan(1000);
  }).toPass();
  await expect(body.locator("body")).not.toHaveAttribute("data-ran");
  await expect(body.getByText("Flour.")).toBeVisible();
  expect(asked).toEqual([]);
  expect(page.context().pages()).toHaveLength(1);
});

test("a body that sends its own frame away reaches no address", async ({ crew, page }) => {
  const asked: string[] = [];
  await page.route("http://away.test/**", async (route) => {
    asked.push(route.request().url());
    await route.fulfill({ body: "Away" });
  });
  const stopped = page.waitForEvent("console", (message) => /frame-src/.test(message.text()));
  const note = await crew.put(NOTE);
  // What is left once the one whole <meta> is taken out of it.
  await crew.rewrite(note, (saved) => ({ ...saved, card: { ...saved.card, body: '<p>Flour.</p><m<meta>eta http-equiv="refresh" content="0;url=http://away.test/refresh">' } }));
  await openCard(crew, /storefront/);
  await stopped;
  expect(asked).toEqual([]);
});

test("the card is 560 px wide until the settings say 800, and a reload keeps it", async ({ crew, page }) => {
  await crew.put(NOTE);
  const width = async (): Promise<number> => (await boxOf(page.frameLocator('[data-testid^="tab-frame-"]').getByRole("article"))).width;
  await openCard(crew, /storefront/);
  await expect.poll(() => width()).toBe(560);
  await crew.panel.getByRole("button", { name: "Crew settings" }).click();
  await crew.tab().getByRole("radio", { name: "Wide, 800 px" }).check();
  await openCard(crew, /storefront/);
  await expect.poll(() => width()).toBe(800);
  await page.reload();
  await expect.poll(() => width()).toBe(800);
});

test("the panel waits for a backend that is not up yet", async ({ crew }) => {
  await crew.put(NOTE);
  await expect(row(crew, /storefront/)).toBeVisible();
  await crew.stopBackend();
  crew.fake.setActiveProject("bakery");
  await expect(crew.panel.getByText("Crew’s background part does not answer. Asking again…")).toBeVisible({ timeout: 15_000 });
  await crew.startBackend();
  await expect(crew.panel.getByText("No cards are waiting on you.")).toBeVisible();
});
