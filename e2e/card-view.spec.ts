// The side panel and the card in its tab, as the user has them: Crew's real frames and backend in the kit's
// window, the cards put up by the command and changed in their files.

import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { expect, type FrameLocator, type Locator, type Page, test as base } from "@playwright/test";
import { answerCard, type CardChange, recommendedAnswers, type SavedCard, withdrawCard } from "pomade-kit/cards";

import type { CardTimes } from "../src/cards/times";
import type { ProjectRoster } from "../src/tasks/projectRoster";
import { AGENT, AS_CREW } from "./support/crew";
import { aMoment } from "./support/pace";
import { type CrewWindow, DECISION, MERGE, NOTE, ORDER, projectRoster, type SettingsWindow, withCrewWindow, withFile, withReply, withSettingsWindow } from "./support/window";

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

/** Presses the panel's gear; the settings stand in a tab of their own. */
const openSettings = async (crew: CrewWindow, page: Page): Promise<FrameLocator> => {
  await crew.panel.getByRole("button", { name: "Crew settings" }).click();
  const tab = () => crew.fake.appTabs.find(({ key }) => key === "settings");
  await expect.poll(tab).toBeDefined();
  return page.frameLocator(`[data-testid="tab-frame-${tab()?.tabId}"]`);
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

test("the icon opens the side panel alone, and no tab while nothing is picked", async ({ crew, page }, info) => {
  await page.getByTestId("strip-crew").click();
  await expect(crew.panel.getByText("No cards are waiting on you.")).toBeVisible();
  await crew.put(NOTE);
  await expect(crew.panel.getByRole("listitem")).toHaveCount(1);
  await page.getByTestId("strip-crew").click();
  await expect(crew.panel.getByRole("listitem")).toHaveCount(1);
  expect(crew.fake.appTabs).toEqual([]);
  await page.screenshot({ path: info.outputPath("panel-alone.png") });
});

test("the settings open in a tab of their own, and the card's tab stays", async ({ crew, page }, info) => {
  const note = await crew.put(NOTE);
  await openCard(crew, /storefront/);
  const gear = crew.panel.getByRole("button", { name: "Crew settings" });
  await gear.click();
  const both = [{ route: `card/${note}` }, { route: "settings", key: "settings", title: "Crew settings" }];
  await expect.poll(() => crew.fake.appTabs).toMatchObject(both);
  // The card is still open, and its row says so.
  await expect(row(crew, /storefront/)).toHaveAttribute("aria-current", "true");
  await gear.click();
  await row(crew, /storefront/).click();
  await expect(crew.tab().getByRole("article", { name: /storefront/ })).toBeVisible();
  expect(crew.fake.appTabs).toMatchObject(both);
  expect(crew.fake.appTabs).toHaveLength(2);
  const settings = crew.fake.appTabs[1]?.tabId ?? "";
  crew.fake.focusAppTab(settings);
  await expect(page.frameLocator(`[data-testid="tab-frame-${settings}"]`).getByRole("heading", { name: "Crew settings" })).toBeVisible();
  await expect(page.frameLocator(`[data-testid="tab-frame-${settings}"]`).getByText("Models by difficulty")).toBeVisible();
  await page.screenshot({ path: info.outputPath("settings-beside.png") });
});

test("an empty tab stays beside the panel and takes the first card picked", async ({ crew }) => {
  const { tabId } = crew.fake.openAppTab();
  await expect(crew.tab().getByRole("heading", { name: "Pick a card in the side panel" })).toBeVisible();
  const note = await crew.put(NOTE);
  await expect(await openCard(crew, /storefront/)).toBeVisible();
  expect(crew.fake.appTabs).toMatchObject([{ tabId, route: `card/${note}` }]);
});

test("a row opens its card in the project's tab, lights up and is read; a revision is unread again", async ({ crew, page }) => {
  await crew.put(NOTE);
  await crew.put(DECISION);

  await expect(await openCard(crew, /storefront/)).toBeVisible();
  await expect(row(crew, /storefront/)).toHaveAttribute("aria-current", "true");
  await expect(crew.panel.getByRole("img", { name: "Unread" })).toHaveCount(1);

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
  await expect(card.getByRole("button", { name: "View" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "View" })).toHaveAttribute("title", "Crew keeps no copy of this file");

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

test("a decision: a question that needs an answer holds the default button, and the answers go with it", async ({ crew }) => {
  const id = await crew.put(ORDER);
  const card = await openCard(crew, /January order/);
  const body = bodyOf(crew);
  const go = card.getByRole("button", { name: "Order it" });
  await expect(card.locator("footer").getByRole("button")).toHaveText(["‹", "›", /^0 of 4 picked/, "Decline⌘3", "Ask me on Friday⌘2", "Order it⌘1", "Chat"]);

  // What is recommended is tagged and not picked; what may be skipped has a default.
  await expect(body.locator("label[data-crew-tag=Recommended]")).toHaveText(["Old Mill Flour"]);
  await expect(body.locator("label[data-crew-tag=Default]")).toHaveText(["Two bags", "Yeast"]);
  await expect(body.locator("input[data-crew-default]")).toHaveCount(2);
  await expect(body.getByText("Default: Thursday")).toBeVisible();
  await expect(body.getByRole("radio", { checked: true })).toHaveCount(0);

  // How far the user is, and that the default button waits for one of them.
  const count = card.getByRole("button", { name: /\d of 4 picked/ });
  await expect(count).toHaveText("0 of 4 picked · 3 defaults · 1 to answer");
  await expect(go).toHaveAttribute("aria-disabled", "true");
  await expect(go).toHaveAttribute("title", "Answer the card’s questions first (⌘1)");
  await go.focus();
  await go.press("Enter");
  await expect(body.getByRole("radio", { name: "Old Mill Flour" })).toBeFocused();
  await expect(body.locator("fieldset[data-crew-wanted] legend")).toHaveText("Which supplier?");

  // "Something else" is no answer until something is written.
  await body.getByRole("radio", { name: "Something else" }).first().check();
  const written = body.getByRole("textbox", { name: "Your own answer to: Which supplier?" });
  await expect(written).toBeFocused();
  await expect(go).toHaveAttribute("aria-disabled", "true");
  await written.fill("The new mill in town");
  await expect(count).toHaveText("1 of 4 picked · 3 defaults");
  await expect(go).not.toHaveAttribute("aria-disabled");
  await expect(body.locator("[data-crew-wanted]")).toHaveCount(0);
  // The first tick keeps what would have come by itself.
  await body.getByRole("checkbox", { name: "Sea salt" }).check();
  await expect(body.getByRole("checkbox", { name: "Yeast" })).toBeChecked();
  await body.getByLabel("Which day?", { exact: true }).selectOption("mon");
  await card.getByLabel("Anything to add?").fill("Before ten, please.");
  expect((await crew.saved(id)).state).toBe("open");
  await go.click();

  await expect(card.getByText(/^You chose/)).toHaveText("You chose Order it");
  await expect(card.getByText("Delivered to the agent")).toBeVisible();
  const saved = await crew.saved(id);
  const proposed = recommendedAnswers(saved.card.body)?.find(({ name }) => name === "bags");
  expect(proposed).toBeDefined();
  expect(saved).toMatchObject({ state: "answered", answered: { button: { id: "order", label: "Order it" }, words: "Before ten, please.", revision: 1 } });
  expect(saved.state === "answered" && saved.answered.answers).toEqual([
    { name: "supplier", values: [], changed: true, written: "The new mill in town" },
    { ...proposed, skipped: true },
    { name: "extras", values: ["yeast", "salt"], labels: ["Yeast", "Sea salt"], changed: true },
    { name: "day", values: ["mon"], labels: ["Monday"], changed: true },
  ]);
  expect(crew.fake.sentAgentTexts.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
  expect(crew.fake.sentAgentTexts[0]?.text).toContain("The new mill in town");

  // It reads back, and takes nothing more.
  await expect(body.getByText("The new mill in town")).toBeVisible();
  for (const name of ["Two bags", "Yeast", "Sea salt"]) await expect(body.getByLabel(name)).toBeChecked();
  await expect(body.getByLabel("Which day?", { exact: true })).toHaveValue("mon");
  for (const control of await body.locator("input, select").all()) await expect(control).toBeDisabled();
  await expect(card.getByRole("log", { name: "Conversation" })).toContainText("youBefore ten, please.");
  await expect(card.getByLabel("Anything to add?")).toHaveCount(0);
  for (const name of ["Order it", "Chat", "Comment"]) await expect(card.getByRole("button", { name, exact: true })).toHaveCount(0);
});

test("Decline waits for no question; a merge and a note's Got it are answers too", async ({ crew }) => {
  const [order, merge, note] = [await crew.put(ORDER), await crew.put(MERGE), await crew.put(NOTE)];
  const answered = async (id: string) => (await crew.fake.callApi("cards.read", { cardId: id })) as { saved: { answered?: { button: { label: string } } } };
  await (await openCard(crew, /January order/)).getByRole("button", { name: "Decline" }).click();
  await expect(crew.tab().getByText(/^You chose/)).toHaveText("You chose Decline");
  expect((await answered(order)).saved.answered?.button.label).toBe("Decline");
  await (await openCard(crew, /order form/)).getByRole("button", { name: "Merge the branch" }).click();
  await expect(crew.tab().getByText(/^You chose/)).toHaveText("You chose Merge the branch");
  expect((await answered(merge)).saved.answered?.button.label).toBe("Merge the branch");
  const opened = await openCard(crew, /storefront/);
  await expect(opened.locator("footer").getByRole("button")).toHaveText(["Got it⌘1", "Chat"]);
  await opened.getByRole("button", { name: "Got it" }).click();
  await expect(crew.tab().getByText(/^You chose/)).toHaveText("You chose Got it");
  expect((await answered(note)).saved.answered?.button.label).toBe("Got it");
  await expect(crew.panel.getByText("No cards are waiting on you.")).toBeVisible();
  await expect.poll(() => crew.fake.sentAgentTexts.length).toBe(3);
});

test("picks and words not sent are kept while another card is shown and when the agent revises the card", async ({ crew }) => {
  await crew.put(ORDER);
  await crew.put(NOTE);
  const card = await openCard(crew, /January order/);
  const body = bodyOf(crew);
  await body.getByLabel("Grain & Co").check();
  await body.getByRole("radio", { name: "Something else" }).nth(1).check();
  await body.getByRole("textbox", { name: "Your own answer to: How many bags?" }).fill("Three");
  await card.getByLabel("Anything to add?").fill("Before ten.");
  await openCard(crew, /storefront/);
  await expect(crew.tab().getByRole("button", { name: "Got it" })).toBeVisible();

  const kept = async () => {
    await expect(body.getByLabel("Grain & Co")).toBeChecked();
    await expect(body.getByRole("textbox", { name: "Your own answer to: How many bags?" })).toHaveValue("Three");
    await expect(card.getByLabel("Anything to add?")).toHaveValue("Before ten.");
    await expect(card.getByRole("button", { name: "Order it" })).not.toHaveAttribute("aria-disabled");
  };
  await openCard(crew, /January order/);
  await kept();
  await crew.put(ORDER.map((arg) => arg.replace("<fieldset>", "<p>The mill has a new price.</p><fieldset>")));
  await expect(body.getByText("The mill has a new price.")).toBeVisible();
  await kept();
});

test("an answer to a card that was changed meanwhile is refused with the reason, and the card shows its new state", async ({ crew }) => {
  const id = await crew.put(DECISION);
  const { deafen } = await crew.withDeafFrames();
  const card = await openCard(crew, /flour supplier/);
  const again = card.getByRole("button", { name: "Ask both again" });
  await expect(again).toBeEnabled();
  await deafen();
  await crew.put(DECISION.map((arg) => arg.replace("stops delivering in January", "stops delivering in March")));
  await expect(bodyOf(crew).getByText(/in January/)).toBeVisible();
  await again.click();
  await expect(card.getByRole("alert")).toHaveText("Your answer was not taken. The answer is to revision 1, and the card is at revision 2.");
  await expect(bodyOf(crew).getByText(/in March/)).toBeVisible();
  expect((await crew.saved(id)).state).toBe("open");
  await expect(again).toBeEnabled();
  await aMoment(crew.page);
  await again.click();
  await expect(card.getByText(/^You chose/)).toHaveText("You chose Ask both again");
  await expect(card.getByRole("alert")).toBeHidden();
});

test("an answered card says why its agent does not have the answer, and when it does", async ({ crew }) => {
  crew.fake.updateAgentTab(AGENT.tabId, { state: "needs-you" });
  await crew.put(NOTE);
  const card = await openCard(crew, /storefront/);
  await card.getByRole("button", { name: "Got it" }).click();
  await expect(card.getByText(/^Not delivered yet/)).toHaveText("Not delivered yet. The agent waits for you in its terminal.");
  crew.fake.updateAgentTab(AGENT.tabId, { state: "idle" });
  await expect(card.getByText("Delivered to the agent")).toBeVisible();
  await expect(card.getByText(/^Not delivered yet/)).toBeHidden();
});

test("Open agent brings the writer's terminal to the front, and is off with the reason when there is none", async ({ crew }) => {
  await crew.put(NOTE);
  const button = (await openCard(crew, /storefront/)).getByRole("button", { name: "Open agent" });
  await button.click();
  await expect.poll(() => crew.fake.focusedAgentTabs).toEqual([AGENT.tabId]);

  crew.fake.updateAgentTab(AGENT.tabId, { sessionId: null });
  await crew.put([...NOTE.slice(0, 1), "lone", "--title", "Written before a session", ...NOTE.slice(4)]);
  crew.fake.closeAgentTab(AGENT.tabId);
  // Its row stands where the other one was pressed.
  await aMoment(crew.page);
  const lone = (await openCard(crew, /before a session/)).getByRole("button", { name: "Open agent" });
  await expect(lone).toBeDisabled();
  await expect(lone).toHaveAttribute("title", "The agent's tab is closed, and Crew does not know its session.");
});

test("Open agent says why when the terminal is gone by the time it is pressed", async ({ crew }) => {
  crew.fake.updateAgentTab(AGENT.tabId, { sessionId: null });
  await crew.put(NOTE);
  const { deafen } = await crew.withDeafFrames();
  const card = await openCard(crew, /storefront/);
  await expect(card.getByRole("button", { name: "Open agent" })).toBeEnabled();
  await deafen();
  crew.fake.closeAgentTab(AGENT.tabId);
  await card.getByRole("button", { name: "Open agent" }).click();
  await expect(card.getByRole("alert")).toHaveText("The agent's tab is closed, and Crew does not know its session.");
});

test("Open agent goes off and on with the agent's tab, with no change of the card", async ({ crew }) => {
  // Crew keeps the writer of this one, and can resume its session.
  const other = await crew.put(DECISION);
  // Nothing says which agent to resume this one with: only an open tab leads to the session.
  const note = await crew.put(NOTE);
  await rm(join(crew.state, "card-agents", `project-${AGENT.projectId}`, `${note}.json`));
  const button = (await openCard(crew, /storefront/)).getByRole("button", { name: "Open agent" });
  await expect(button).toBeEnabled();
  crew.fake.closeAgentTab(AGENT.tabId);
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("title", "The agent's session is not open in any tab, and this Mac does not know which agent to resume it with.");
  const { tabId } = (await crew.fake.callApi("cards.openAgent", { cardId: other }, AS_CREW)) as { tabId: string };
  await expect(button).toBeEnabled();
  crew.fake.updateAgentTab(tabId, { sessionId: "another-session" });
  await expect(button).toBeDisabled();
  crew.fake.updateAgentTab(tabId, { sessionId: AGENT.sessionId });
  await expect(button).toBeEnabled();
  await button.click();
  await expect.poll(() => crew.fake.focusedAgentTabs).toEqual([tabId]);
});

test("a card's conversation stands beside it, grows as the agent replies, and stays on the answered card", async ({ crew }) => {
  await crew.put(DECISION);
  const card = await openCard(crew, /flour supplier/);
  const said = card.getByRole("log", { name: "Conversation" });
  await expect(card.getByRole("button", { name: "Go with these" })).toBeVisible();
  await expect(said).toHaveCount(0);

  const body = bodyOf(crew);
  await body.getByRole("radio", { name: /Grain/ }).check();
  await card.getByLabel("Anything to add?").pressSequentially("Which one ");
  await crew.put(withReply(DECISION, "Added the delivery days.\nThe prices are the same."));
  await expect(said.locator("p")).toHaveText([/^Added the delivery days\.\nThe prices are the same\.\d{1,2}:\d\d(\s[AP]M)?$/]);
  await expect(said.getByText("crew", { exact: true })).toBeVisible();
  // The foot has gone to the column with the words in it, and the keyboard with them.
  await crew.page.keyboard.type("is cheaper?");
  await expect(card.getByLabel("Anything to add?")).toHaveValue("Which one is cheaper?");
  await card.getByLabel("Anything to add?").fill("");
  await crew.put(withReply(DECISION, "Old Mill has the bags again."));
  await expect(said.locator("p")).toHaveCount(2);
  await expect(said.locator("p").last()).toContainText("Old Mill has the bags again.");
  await expect(body.getByRole("radio", { name: /Grain/ })).toBeChecked();

  // One surface: some 560 px of card and the conversation at its right, down to the card's foot.
  const [whole, column] = [await boxOf(card), await boxOf(card.getByRole("complementary"))];
  expect(whole.width - column.width).toBeCloseTo(560, -1);
  expect(column.x + column.width).toBeCloseTo(whole.x + whole.width - 1, 0);
  expect(column.y + column.height).toBeCloseTo(whole.y + whole.height - 1, 0);

  await aMoment(crew.page);
  await card.getByRole("button", { name: "Go with these" }).click();
  await expect(card.getByText(/^You chose/)).toBeVisible();
  await expect(said.locator("p")).toHaveCount(2);
});

test("the card of an agent in a terminal takes no file, and its words are found with ⌘F", async ({ crew }) => {
  await crew.put(withReply(DECISION, "Old Mill has the bags again."));
  const card = await openCard(crew, /flour supplier/);
  await expect(card.getByRole("log", { name: "Conversation" })).toBeVisible();
  await expect(card.locator("input[type=file]")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Add files" })).toHaveCount(0);
  await card.getByLabel("Anything to add?").press("ControlOrMeta+f");
  await crew.page.keyboard.type("bags again");
  await expect(card.getByRole("search").getByRole("status")).toHaveText("1 of 1");
  await crew.page.keyboard.press("Escape");
  await expect(card.getByLabel("Anything to add?")).toBeFocused();
});

test("a long conversation scrolls by itself: it follows new lines, and stays where the user reads", async ({ crew }) => {
  await crew.put(NOTE);
  const words = (line: number) => `Line ${line}. ${"The basket and the opening hours are in one row now. ".repeat(6)}`;
  for (let line = 1; line <= 9; line++) await crew.put(withReply(NOTE, words(line)));
  const card = await openCard(crew, /storefront/);
  const list = card.getByRole("region", { name: "Messages" });
  await expect(list.getByText(/^Line 9\./)).toBeInViewport({ ratio: 1 });
  await expect(list.getByText(/^Line 1\./)).not.toBeInViewport();
  await crew.put(withReply(NOTE, words(10)));
  await expect(list.getByText(/^Line 10\./)).toBeInViewport({ ratio: 1 });
  await list.evaluate((element) => element.scrollTo(0, 0));
  await expect(list.getByText(/^Line 1\./)).toBeInViewport({ ratio: 1 });
  await crew.put(withReply(NOTE, words(11)));
  await expect(list.locator("p")).toHaveCount(11);
  await expect(list).toHaveJSProperty("scrollTop", 0);
});

test("in a narrow card the title keeps its words whole beside the risk chart, and the text gets as much room", async ({ crew, page }) => {
  await page.setViewportSize({ width: 284 + 394, height: 760 });
  await crew.put(MERGE);
  const card = await openCard(crew, /order form/);
  expect((await boxOf(card)).width).toBeLessThan(440);
  const [title, chart] = [await boxOf(card.getByRole("heading", { level: 1 })), await boxOf(card.locator("[data-risk-chart]"))];
  expect(title.width).toBeGreaterThan(130);
  // The rings stand in the middle of the chart's box, 80 px wide.
  expect(title.x + title.width).toBeLessThanOrEqual(chart.x + chart.width / 2 - 40);
  const room = await boxOf(card.frameLocator("iframe").locator("[data-crew-inset]"));
  expect(Math.abs(room.x - (title.x + title.width))).toBeLessThanOrEqual(1);
});

test("in a narrow tab the conversation is under the card's text, and hiding it gives the text its room", async ({ crew, page }) => {
  await page.setViewportSize({ width: 800, height: 760 });
  await crew.put(MERGE);
  await crew.put(withReply(MERGE, "The phone field takes spaces now."));
  const card = await openCard(crew, /order form/);
  const column = card.getByRole("complementary", { name: "Conversation" });
  await expect(column).toContainText("The phone field takes spaces now.");
  await expect(card.locator("[data-risk-chart]")).toBeVisible();
  const text = card.getByRole("region", { name: "Card" });
  const [whole, side, shown] = [await boxOf(card), await boxOf(column), await boxOf(text)];
  expect(side.y).toBeGreaterThanOrEqual(shown.y + shown.height);
  expect(side.width).toBeCloseTo(whole.width - 2, 0);
  await card.getByRole("button", { name: "Hide the conversation" }).click();
  await expect(card.getByTitle("Show the conversation")).toHaveText("crewThe phone field takes spaces now.Show");
  expect((await boxOf(text)).height).toBeGreaterThan(shown.height + 80);
  // What the agent says does not take the room back.
  await crew.put(withReply(MERGE, "And dashes."));
  await expect(card.getByTitle("Show the conversation")).toContainText("And dashes.");
});

test("words written on a note go to the agent with Got it", async ({ crew }) => {
  const id = await crew.put(NOTE);
  const card = await openCard(crew, /storefront/);
  await card.getByLabel("Anything to add?").fill("Make the hours bold.");
  await card.getByRole("button", { name: "Got it" }).click();
  await expect(card.getByText("Delivered to the agent")).toBeVisible();
  expect(await crew.saved(id)).toMatchObject({ state: "answered", answered: { button: { label: "Got it" }, words: "Make the hours bold." } });
  expect(crew.fake.sentAgentTexts.map(({ text }) => text)).toEqual([expect.stringContaining("Make the hours bold.")]);
  await expect(card.getByRole("log", { name: "Conversation" })).toContainText("youMake the hours bold.");
});

test("the body follows the theme, and keeps what was picked", async ({ crew }) => {
  const id = await crew.put(DECISION);
  await crew.rewrite(id, (saved) => ({ ...saved, card: { ...saved.card, body: `${saved.card.body}<p data-inf-theme="light">By day</p><p data-inf-theme="dark">By night</p>` } }));
  await openCard(crew, /flour supplier/);
  const body = bodyOf(crew);
  await expect(body.getByText("By day")).toBeVisible();
  await expect(body.getByText("By night")).toBeHidden();
  await body.getByRole("radio", { name: /Grain/ }).check();
  crew.fake.setTheme("dark");
  await expect(body.getByText("By night")).toBeVisible();
  await expect(body.getByText("By day")).toBeHidden();
  await expect(body.getByRole("radio", { name: /Grain/ })).toBeChecked();
});

test("the body draws its pictures; a press shows them over the window, a right-click opens one in a tab", async ({ crew }) => {
  await crew.writePicture("before.png");
  // Another picture of the window: the card's row is in it.
  await crew.put(NOTE);
  await expect(row(crew, /storefront/)).toBeVisible();
  await crew.writePicture("after.png");
  const id = await crew.put(["--id", "header", "--title", "The header, before and after", "--body", '<p>Before:</p><img src="before.png" alt="The old header"><p>After:</p><img src="after.png" alt="The new header">']);
  const card = await openCard(crew, /before and after/);
  const pictures = bodyOf(crew).getByRole("img");
  await expect(pictures).toHaveCount(2);
  for (const picture of await pictures.all()) await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  const paths = [...(await crew.saved(id)).card.body.matchAll(/crew-picture:([^"]+)/g)].map(([, name]) => `Apps/pomade-crew/cards/project-${AGENT.projectId}/${id}/${name}`);
  expect(new Set(paths).size).toBe(2);
  await bodyOf(crew).getByAltText("The new header").click();
  await expect.poll(() => crew.fake.pictureShows).toEqual([{ paths, start: 1 }]);
  await bodyOf(crew).getByAltText("The old header").press("Enter");
  await expect.poll(() => crew.fake.pictureShows).toHaveLength(2);
  expect(crew.fake.pictureShows[1]).toEqual({ paths, start: 0 });

  // The kept file is on the disk; the fake's own tree does not see it.
  crew.fake.writeFile(paths[0] ?? "", "");
  await bodyOf(crew).getByAltText("The old header").click({ button: "right" });
  const item = card.getByRole("menuitem", { name: "Open in a new tab" });
  await expect(item).toBeVisible();
  await card.page().keyboard.press("Escape");
  await expect(item).toBeHidden();
  await bodyOf(crew).getByAltText("The old header").click({ button: "right" });
  await item.click();
  await expect(item).toBeHidden();
  await expect.poll(() => crew.fake.openedTabs.filter(({ kind }) => kind === "file")).toEqual([{ kind: "file", projectId: AGENT.projectId, path: paths[0] }]);
});

test("an answered and a withdrawn card say what became of them and are read-only", async ({ crew }) => {
  const answered = await crew.put(DECISION);
  const card = await openCard(crew, /flour supplier/);
  await expect(card.getByText(/^You chose/)).toBeHidden();
  // Answered while it is open on the screen.
  const answers = [{ name: "supplier", values: ["grain"], labels: ["Grain & Co"], changed: true }];
  await crew.rewrite(answered, (saved) => changed(answerCard(saved, { button: "go", revision: 1, words: "The 25 kg bags.", answers, at: new Date(2025, 11, 18, 14, 2).getTime() })));
  await expect(card.getByText(/^You chose/)).toHaveText("You chose Go with these");
  for (const time of await card.getByText("18 Dec 2025").all()) await expect(time).toHaveAttribute("title", /^18 Dec 2025, (2:02\sPM|14:02)$/);
  await expect(card.getByRole("log", { name: "Conversation" })).toContainText("youThe 25 kg bags.");
  await expect(bodyOf(crew).getByRole("radio", { name: /Grain/ })).toBeChecked();
  await expect(bodyOf(crew).getByRole("radio", { name: /Grain/ })).toBeDisabled();

  const note = await crew.put(NOTE);
  await crew.rewrite(note, (saved) => changed(withdrawCard(saved, { reason: "It is live.", at: Date.now() })));
  await crew.panel.getByRole("button", { name: /^Answered/ }).click();
  await expect((await openCard(crew, /storefront/)).getByText(/^Withdrawn: /)).toHaveText("Withdrawn: It is live.");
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
  // A link goes to Pomade, which opens it where the user's setting says.
  await expect.poll(() => crew.fake.openedLinks.map(({ url }) => url)).toEqual([`${away}/link`, `${away}/link`, `${away}/drawn`]);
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
  const width = async (): Promise<number> => (await boxOf(crew.tab().getByRole("article"))).width;
  await openCard(crew, /storefront/);
  await expect.poll(() => width()).toBe(560);
  await (await openSettings(crew, page)).getByRole("radio", { name: "Wide, 800 px" }).check();
  await openCard(crew, /storefront/);
  await expect.poll(() => width()).toBe(800);
  await page.reload();
  await expect.poll(() => width()).toBe(800);
});

test("a card that asks for more width gets it, up to the tab's, and one that asks for less keeps the setting's", async ({ crew, page }) => {
  await page.setViewportSize({ width: 1500, height: 880 });
  await crew.put([...NOTE.slice(0, 1), "wide", "--title", "A wide one", ...NOTE.slice(4), "--width", "wide"]);
  await crew.put([...NOTE.slice(0, 1), "full", "--title", "A full one", ...NOTE.slice(4), "--width", "full"]);
  await crew.put(NOTE);
  const width = async (card: Locator): Promise<number> => (await boxOf(card)).width;
  const wide = await openCard(crew, /A wide one/);
  await expect.poll(() => width(wide)).toBe(800);
  const full = await openCard(crew, /A full one/);
  await expect.poll(() => width(full)).toBe(1040);
  await page.setViewportSize({ width: 1100, height: 880 });
  const room = (await boxOf(crew.tab().locator("main"))).width - 48;
  expect(room).toBeLessThan(1040);
  await expect.poll(() => width(full)).toBe(room);

  await page.setViewportSize({ width: 1500, height: 880 });
  await (await openSettings(crew, page)).getByRole("radio", { name: "Wide, 800 px" }).check();
  // A short note's file says "regular", 560 px.
  const note = await openCard(crew, /storefront/);
  await expect.poll(() => width(note)).toBe(800);
  await openCard(crew, /A full one/);
  await expect.poll(() => width(full)).toBe(1040);
});

test("another app can read a card and do nothing to it; the Owner still answers it on the screen", async ({ crew }) => {
  const id = await crew.put(DECISION);
  const card = await openCard(crew, /flour supplier/);
  const request = { cardId: id, projectId: AGENT.projectId, revision: 1, button: "ask" };
  for (const caller of [{ from: "pomade-runner" }, undefined]) {
    await expect(crew.fake.callApi("cards.answer", request, caller)).rejects.toMatchObject({ code: "capability-denied", message: "Crew alone may call cards.answer." });
    await expect(crew.fake.callApi("cards.openAgent", { cardId: id }, caller)).rejects.toMatchObject({ code: "capability-denied" });
    await expect(crew.fake.callApi("cards.emit", { caller: { tabId: AGENT.tabId, projectId: AGENT.projectId }, params: { title: "Not mine", body: "<p>No.</p>" } }, caller)).rejects.toMatchObject({ code: "capability-denied" });
  }
  expect(await crew.fake.callApi("cards.list", {}, { from: "pomade-runner" })).toMatchObject({ count: 1, cards: [{ cardId: id, state: "open" }] });
  expect((await crew.saved(id)).state).toBe("open");
  expect(crew.fake.focusedAgentTabs).toEqual([]);

  await card.getByRole("button", { name: "Ask both again" }).click();
  await expect.poll(async () => (await crew.saved(id)).state).toBe("answered");
});

test("the settings name the skill and its folder after the note was dismissed", async ({ crew, page }) => {
  crew.fake.openAppTab();
  const note = crew.tab().getByRole("complementary", { name: "Skill for agents" });
  await note.getByRole("button", { name: "Got it" }).click();
  await expect(note).toBeHidden();

  const section = (await openSettings(crew, page)).getByRole("region", { name: "Skill for agents" });
  await expect(section).toContainText("pomade-crew-cards, at /fake/apps/pomade-crew/skills/pomade-crew-cards.");
  await expect(section).toContainText("copy or link that folder into the agent’s skills folder.");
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

/** A Tuesday, on the page's clock. */
const TUESDAY = new Date(2026, 11, 22, 12);
const at = (day: number, hour: number, minute: number): string => new Date(2026, 11, day, hour, minute).toISOString();
const ROOM = projectRoster({ haiku: 62, sonnet: 62, opus: 62, fable: 38 });

/** The rows of "Models by difficulty": the two picks, and what a start would get. */
const levels = async ({ settings }: SettingsWindow): Promise<string[][]> => {
  const rows = settings.getByRole("region", { name: "Models by difficulty" }).getByRole("group");
  await expect(rows).toHaveCount(4);
  return rows.evaluateAll((all) => all.map((row) => [...[...row.querySelectorAll("select")].map((select) => select.selectedOptions[0]?.text ?? ""), ...[...(row.lastElementChild?.children ?? [])].map((line) => line.textContent.replaceAll("\u00a0", " "))]));
};
const ticks = ({ settings }: SettingsWindow) => settings.getByRole("region", { name: "Agents for crewmates" }).getByRole("checkbox");

test("the settings show the starting table and what a start gets now, and ask for every project's agents", async ({ page }) => {
  await withSettingsWindow(page, ROOM, async (window) => {
    await expect.poll(() => levels(window)).toEqual([
      ["Sonnet", "Medium", "Sonnet on claude", "62% left"],
      ["Opus", "Medium", "Opus on claude", "62% left"],
      ["Fable", "Medium", "Fable on claude", "38% left"],
      ["Fable", "Extra high", "Fable on claude", "38% left"],
    ]);
    await expect(window.settings.getByRole("region", { name: "Models by difficulty" })).toContainText("The agent that starts a crewmate says how hard the task is, else it is Normal.");
    expect(window.asked.every((params) => JSON.stringify(params) === "{}")).toBe(true);
    await expect(window.settings.getByLabel("Model for Normal").locator("option")).toHaveText(["Haiku", "Sonnet", "Opus", "Fable"]);
    await expect(window.settings.getByLabel("Reasoning for Normal").locator("option")).toHaveText(["Low", "Medium", "High", "Extra high", "Max"]);
    // Codex is not offered, and an account without a name goes by its plan, never by its id.
    const agents = window.settings.getByRole("region", { name: "Agents for crewmates" });
    await expect(agents.locator("label")).toHaveText(["claudeMain", "claude-coderMain", "claude-libraMain", "claude-personalTeam"]);
    await expect(window.settings.getByText("account-")).toHaveCount(0);
    await expect(ticks(window).nth(0)).toBeChecked();
    await expect(agents.getByRole("checkbox", { checked: true })).toHaveCount(1);
  });
});

test("a pick in the settings is saved at once and kept after a reload, with a reasoning the new model takes", async ({ page }) => {
  const second = { model: "sonnet", effort: "low" };
  const saved = { low: [{ model: "opus", effort: "max" }, second] };
  await withSettingsWindow(
    page,
    projectRoster({ haiku: 62, sonnet: 62, opus: 62, fable: 38 }, { haiku: [], sonnet: ["low", "medium", "high"] }),
    async (window) => {
      const { settings } = window;
      await settings.getByLabel("Model for Simple").selectOption("Sonnet");
      await expect(settings.getByLabel("Reasoning for Simple")).toHaveValue("high");
      await settings.getByLabel("Reasoning for Hard").selectOption("Low");
      await settings.getByLabel("Model for Normal").selectOption("Haiku");
      const kept = [
        ["Sonnet", "High", "Sonnet on claude", "62% left"],
        ["Haiku", "Haiku on claude", "62% left"],
        ["Fable", "Low", "Fable on claude", "38% left"],
        ["Fable", "Extra high", "Fable on claude", "38% left"],
      ];
      expect(await levels(window)).toEqual(kept);
      await expect(settings.getByRole("group", { name: "Normal" })).toContainText("No reasoning setting");
      await page.reload();
      await expect.poll(() => levels(window)).toEqual(kept);
      // What the level holds after its first model stays.
      await settings.getByLabel("Model for Normal").selectOption("Opus");
      await expect(settings.getByLabel("Reasoning for Normal")).toHaveValue("medium");
      await expect
        .poll(() => window.fake.state.modelsByLevel)
        .toEqual({
          low: [{ model: "sonnet", effort: "high" }, second],
          medium: [{ model: "opus", effort: "medium" }],
          high: [{ model: "fable", effort: "low" }],
          premium: [{ model: "fable", effort: "xhigh" }],
        });
    },
    { modelsByLevel: saved },
  );
});

test("the settings follow the limits: a used-up model gives way to another level's, and with none left there is no start", async ({ page }) => {
  await page.clock.setFixedTime(TUESDAY);
  await withSettingsWindow(page, ROOM, async (window) => {
    await expect.poll(async () => (await levels(window))[1]).toEqual(["Opus", "Medium", "Opus on claude", "62% left"]);
    window.answers(() => projectRoster({ haiku: 41, sonnet: 41, opus: at(24, 9, 0), fable: at(22, 18, 40) }), "limits.changed");
    await expect.poll(async () => (await levels(window)).map((row) => row.slice(2))).toEqual([
      ["Sonnet on claude", "41% left"],
      ["Sonnet on claude", "Opus is used up until Thu 9:00 AM"],
      ["No start until 6:40 PM", "Fable and Opus are used up"],
      ["No start until 6:40 PM", "Fable is used up"],
    ]);
    window.answers(() => projectRoster({ haiku: 5, sonnet: at(22, 18, 40), opus: at(22, 18, 40), fable: at(24, 9, 0) }), "limits.changed");
    await expect.poll(async () => (await levels(window)).map((row) => row.slice(2))).toEqual([
      ["No start until 6:40 PM", "all three models are used up"],
      ["No start until 6:40 PM", "Opus and Sonnet are used up"],
      ["No start until 6:40 PM", "Fable and Opus are used up"],
      ["No start until Thu 9:00 AM", "Fable is used up"],
    ]);
    await expect(window.settings.getByText("No start until Thu 9:00 AM")).toHaveCSS("color", "rgb(186, 65, 81)");
  });
});

test("without the Agents app the settings show the saved models, dimmed, and say why", async ({ page }) => {
  await withSettingsWindow(page, "absent", async (window) => {
    await expect(window.settings.getByText("The Agents app is off, so its agents and limits are not known.")).toBeVisible();
    expect(await levels(window)).toEqual([
      ["Sonnet", "Medium", "Sonnet", "limits not known"],
      ["Opus", "Medium", "Opus", "limits not known"],
      ["Fable", "Medium", "Fable", "limits not known"],
      ["Fable", "Extra high", "Fable", "limits not known"],
    ]);
    for (const select of await window.settings.getByRole("combobox").all()) await expect(select).toBeDisabled();
    await expect(ticks(window)).toHaveCount(0);
  });
});

test("until the Agents app answers the settings claim nothing, and an answer that is no project roster counts as none", async ({ page }) => {
  await withSettingsWindow(page, ROOM, async (window) => {
    const { settings } = window;
    await expect(ticks(window)).toHaveCount(4);
    let answer: (roster: unknown) => void = () => undefined;
    window.answers(() => new Promise((done) => (answer = done)));
    const asks = window.asked.length;
    await page.reload();
    await expect.poll(() => levels(window)).toEqual([
      ["Sonnet", "Medium", "", ""],
      ["Opus", "Medium", "", ""],
      ["Fable", "Medium", "", ""],
      ["Fable", "Extra high", "", ""],
    ]);
    await expect(settings.getByLabel("Model for Simple")).toBeDisabled();
    await expect(settings.getByLabel("Model for Simple")).toHaveCSS("opacity", "1");
    await expect(settings.getByText("The Agents app is off")).toHaveCount(0);
    const table = settings.getByRole("region", { name: "Models by difficulty" });
    const before = await boxOf(table);
    await expect.poll(() => window.asked.length).toBeGreaterThan(asks);
    answer(ROOM);
    await expect(ticks(window)).toHaveCount(4);
    expect(await boxOf(table)).toEqual(before);
    window.answers(() => ({ agents: "none" }), "roster.changed");
    await expect(settings.getByText("The Agents app is off, so its agents and limits are not known.")).toBeVisible();
  });
});

test("the settings keep the newest answer when an older one comes late, and ask again each minute", async ({ page }) => {
  await page.clock.install({ time: TUESDAY });
  await withSettingsWindow(page, ROOM, async (window) => {
    const simple = async () => (await levels(window))[0]?.at(-1);
    await expect.poll(simple).toBe("62% left");
    let late: (roster: ProjectRoster) => void = () => undefined;
    const before = window.asked.length;
    window.answers(() => new Promise((done) => (late = done)), "limits.changed");
    await expect.poll(() => window.asked.length).toBe(before + 1);
    window.answers(() => projectRoster({ sonnet: 40, opus: 40, fable: 40 }), "limits.changed");
    await expect.poll(simple).toBe("40% left");
    // Everything the page shows from here on, however short.
    const root = window.settings.locator("html");
    await root.evaluate((html) => {
      html.dataset.shown = "";
      new MutationObserver(() => (html.dataset.shown += document.body.innerText)).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    late(projectRoster({ sonnet: 99, opus: 99, fable: 99 }));
    window.answers(() => projectRoster({ sonnet: 30, opus: 30, fable: 30 }));
    await page.clock.fastForward(61_000);
    await expect.poll(simple).toBe("30% left");
    await expect(root).toHaveAttribute("data-shown", /30% left/);
    await expect(root).not.toHaveAttribute("data-shown", /99% left/);
  });
});

test("a saved model, effort or agent that is gone stays, is shown as missing, and is changed by hand", async ({ page }) => {
  const saved = { low: [{ model: "opus-9", effort: "low" }], premium: [{ model: "fable", effort: "ultra" }] };
  await withSettingsWindow(
    page,
    ROOM,
    async (window) => {
      const { settings } = window;
      await expect.poll(() => levels(window)).toEqual([
        ["Opus-9 (missing)", "Low", "Opus on claude", "Opus-9 is missing"],
        ["Opus", "Medium", "Opus on claude", "62% left"],
        ["Fable", "Medium", "Fable on claude", "38% left"],
        ["Fable", "Ultra (missing)", "No start", "Ultra is missing for Fable"],
      ]);
      expect(window.fake.state.modelsByLevel).toEqual(saved);
      await settings.getByLabel("Reasoning for On demand").selectOption("Max");
      await expect(settings.getByLabel("Reasoning for On demand").locator("option")).toHaveCount(5);
      await settings.getByLabel("Model for Simple").selectOption("Haiku");
      await expect.poll(async () => (await levels(window))[0]).toEqual(["Haiku", "Low", "Haiku on claude", "62% left"]);

      const gone = settings.getByRole("checkbox", { name: "claude-old" });
      await expect(gone).toBeChecked();
      await expect(settings.locator("label", { hasText: "claude-old" })).toContainText("missing");
      await gone.click();
      await expect(gone).toHaveCount(0);
      await expect.poll(() => window.fake.state.crewmateAgents).toEqual(["claude"]);
    },
    { modelsByLevel: saved, crewmateAgents: ["claude", "claude-old"] },
  );
});

test("the ticked agents are saved at once, and a start goes to the one with the most left", async ({ page }) => {
  await withSettingsWindow(page, ROOM, async (window) => {
    const { settings } = window;
    const simple = async () => (await levels(window))[0]?.slice(2);
    await expect(ticks(window)).toHaveCount(4);
    const personal = settings.getByRole("checkbox", { name: "claude-personal" });
    await personal.focus();
    await personal.press("Space");
    await expect(personal).toBeChecked();
    expect(await simple()).toEqual(["Sonnet on claude-personal", "91% left"]);
    await page.reload();
    await expect(personal).toBeChecked();
    expect(await simple()).toEqual(["Sonnet on claude-personal", "91% left"]);
    await personal.uncheck();
    await settings.getByRole("checkbox", { name: "claude Main", exact: true }).uncheck();
    expect(await simple()).toEqual(["No start", "no agent is chosen below"]);
    await expect.poll(() => window.fake.state.crewmateAgents).toEqual([]);
  });
});

test("the time a card is in front of the Owner is counted, and behind another tab it is not", async ({ crew, page }) => {
  const cardId = await crew.put(DECISION);
  const times = async (): Promise<CardTimes> => ((await crew.fake.callApi("cards.read", { projectId: AGENT.projectId, cardId })) as unknown as { times: CardTimes }).times;
  const reviewing = async (): Promise<number> => (await times()).reviewing ?? -1;
  expect(await times()).toMatchObject({ firstShownAt: null, reviewing: 0 });

  await openCard(crew, /flour supplier/);
  const cardTab = crew.fake.appTabs[0]?.tabId ?? "";
  // What the Owner does in the body reaches the count, though the body is a frame of its own.
  await crew.tab().locator("html").evaluate((root) => window.addEventListener("message", ({ data }: MessageEvent<{ crewCard?: { type: string } } | null>) => {
    if (data?.crewCard?.type === "acted") root.dataset.acted = "";
  }));
  await bodyOf(crew).getByText(/stops delivering in January/).hover();
  await expect(crew.tab().locator("html")).toHaveAttribute("data-acted", "");
  await expect.poll(async () => (await times()).firstShownAt).not.toBeNull();

  // A tab of another project comes over it: what was counted is written beside the card, and no more comes.
  crew.fake.openAppTab({ projectId: "bakery", route: "settings" });
  await expect(page.getByTestId(`tab-frame-${cardTab}`)).toBeHidden();
  const spans = async (): Promise<{ from: number; to: number }[]> => {
    const folder = join(crew.cards, `project-${AGENT.projectId}`);
    const [name = ""] = (await readdir(folder)).filter((each) => each.startsWith(`${cardId}.reviews.`));
    return (await readFile(join(folder, name), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { kind: string; from: number; to: number }).filter(({ kind }) => kind === "review");
  };
  await expect.poll(spans).toHaveLength(1);
  const before = await reviewing();
  expect(before).toBeGreaterThan(0);
  const hiddenAt = Date.now();
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing happens is what is looked for, and the frame looks once a second
  await page.waitForTimeout(3000);
  expect(await reviewing()).toBe(before);

  await page.getByTestId(`tab-${cardTab}`).click();
  await expect(crew.tab().getByRole("article", { name: /flour supplier/ })).toBeVisible();
  await crew.tab().getByRole("heading", { name: /flour supplier/ }).hover();
  await crew.tab().getByRole("textbox", { name: "Anything to add?" }).fill("The mill it is.");
  await page.getByTestId(`tab-${crew.fake.appTabs.at(-1)?.tabId}`).click();
  await expect.poll(spans).toHaveLength(2);
  expect((await spans())[1]?.from).toBeGreaterThanOrEqual(hiddenAt + 3000);
  expect((await crew.card(["show", cardId])).stdout).toMatch(/times:\n {2}raised: .*\n {2}first_shown: "?\d{4}-.*\n {2}answered: not yet\n {2}reviewing: "\d+s"/);
});
