// The Group Leader's screen in Pomade's full-screen place: opened by the Host API, over the whole area, and as it was left
// when the Owner comes back from a project.

import { expect, type FrameLocator, type Locator, test as base } from "@playwright/test";

import type { CardTimes } from "../src/cards/times";
import { AGENT, AS_CREW, CREWMATE_SESSION } from "./support/crew";
import { type MateStage, withMateStage } from "./support/mateStage";
import { aMoment } from "./support/pace";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, DECISION, NOTE, ORDER, withCrewWindow } from "./support/window";

const GROUP = { id: "g-shop", name: "Shop" };

const test = base.extend<{ stage: MateStage; crew: CrewWindow }>({
  stage: async ({ page }, use) => withMateStage(page, {}, use),
  crew: async ({ page }, use) => withCrewWindow(page, use, undefined, { group: GROUP }),
});

const crewmate = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("list", { name: "Crew" }).getByRole("button", { name });
const inList = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name });

/** A crewmate on its first turn. */
async function atWork(crew: CrewWindow): Promise<string> {
  expect(await crew.crew(["start", "--title", "Add a timer", "--goal", "A question closes in time.", "--user-words", "Give them a clock!"])).toMatchObject({ exitCode: 0 });
  const tabId = crew.fake.agentTabs.at(-1)?.tabId ?? "";
  crew.fake.updateAgentTab(tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  return tabId;
}

test("the screen takes the whole area, one frame a group, and is as it was after a visit to a project", async ({ stage: { page, fake, screen, place } }) => {
  await expect(screen.getByRole("heading", { name: "Pomade" })).toBeVisible();
  expect(fake.screenOpens).toEqual([{ screen: "first-mate", key: "g-pomade" }]);
  const size = await screen.locator("#root > div").evaluate((element) => ({ ...element.getBoundingClientRect().toJSON() }) as { width: number; height: number });
  expect(size).toMatchObject({ x: 0, y: 0, width: 1288, height: 820 });

  await inList(screen, /Which columns does the roster/).click();
  await screen.getByRole("textbox", { name: "Anything to add?" }).fill("Keep the name wide.");
  await screen.getByRole("button", { name: "Open terminal" }).click();
  await screen.locator("html").evaluate((root) => void (root.dataset.first = ""));
  await place.leave();
  await expect(page.locator("iframe[data-screen]")).toBeHidden();

  await place.open("g-pomade");
  await expect(screen.locator("html[data-first]")).toHaveCount(1);
  await expect(screen.getByRole("textbox", { name: "Anything to add?" })).toHaveValue("Keep the name wide.");
  await expect(page.getByRole("region", { name: /^Terminal CREW-\d+ Read the roster from Crew$/ })).toBeVisible();
  // It has the keyboard.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: /^Terminal / })).toBeHidden();
});

test("Open in project goes to the crewmate's own tab each time, and Stop ends its turn at once", async ({ crew }) => {
  test.slow();
  const tabId = await atWork(crew);
  const place = await screenPlace(crew.page, crew.fake);
  const screen = await place.open(GROUP.id);
  await crewmate(screen, /^Add a timer, QuizLab, Working$/).click();
  const task = screen.getByRole("region", { name: /^Task: / });
  const tabs = crew.fake.agentTabs.length;
  for (const visits of [[tabId], [tabId, tabId]]) {
    await aMoment(crew.page);
    await task.getByRole("button", { name: "Open in project" }).click();
    await expect.poll(() => crew.fake.focusedAgentTabs).toEqual(visits);
    await place.leave();
    await place.open(GROUP.id);
  }
  expect([crew.fake.agentTabs.length, crew.fake.appTabs.length]).toEqual([tabs, 0]);

  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(task.getByText("Stopped by you")).toBeVisible();
  expect([crew.fake.interruptedAgentTabs, crew.fake.closedAgentTabs]).toEqual([[tabId], [tabId]]);
  // Its branch is still checked out in its worktree.
  expect((await crew.git("worktree", "list")).split("\n")).toHaveLength(2);

  await task.getByRole("button", { name: "Continue", exact: true }).click();
  await expect.poll(() => crew.fake.agentTabs.filter(({ sessionId }) => sessionId === CREWMATE_SESSION).length).toBe(1);
  const back = crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId ?? "";
  await expect.poll(() => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === back).map(({ text }) => text)).toEqual([expect.stringContaining("Your session had ended, and is open again.")]);
  await expect(task.getByText("Idle", { exact: true })).toBeVisible();
  await task.getByRole("button", { name: "Open in project" }).click();
  await expect.poll(() => crew.fake.focusedAgentTabs.at(-1)).toBe(back);
});

test("behind a project the screen's card is not in front of the Owner: its time stands, and a new version stays unread", async ({ crew }) => {
  test.slow();
  const tabId = await atWork(crew);
  const put = () => crew.card(["emit", ...DECISION], { POMADE_TAB_ID: tabId });
  const id = /\((card-[a-z0-9-]+)\)/.exec((await put()).stdout)?.[1] ?? "";
  const seen = (): unknown => (crew.fake.state[`seen.${AGENT.projectId}`] as Record<string, number> | undefined)?.[id];
  const reviewing = async (): Promise<number> => ((await crew.fake.callApi("cards.read", { projectId: AGENT.projectId, cardId: id })) as unknown as { times: CardTimes }).times.reviewing ?? -1;
  const place = await screenPlace(crew.page, crew.fake);
  const screen = await place.open(GROUP.id);
  await inList(screen, /flour supplier/).click();
  await screen.getByRole("heading", { name: /flour supplier/ }).hover();
  await expect.poll(seen).toBe(1);
  await expect.poll(reviewing, { timeout: 20_000 }).toBeGreaterThan(0);

  await place.leave();
  // The Owner works in Crew's side panel.
  await crew.panel.getByRole("button", { name: "Crew settings" }).focus();
  // eslint-disable-next-line playwright/no-wait-for-timeout -- the frame looks once a second whether the card is still in front, and nothing shows that it did
  await crew.page.waitForTimeout(1500);
  const before = await reviewing();
  expect(await put()).toMatchObject({ exitCode: 0 });
  await expect.poll(async () => (await crew.saved(id)).revision).toBe(2);
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come: longer than the five seconds in which a frame tells of a time that goes on
  await crew.page.waitForTimeout(6500);
  expect([await reviewing(), seen()]).toEqual([before, 1]);

  await place.open(GROUP.id);
  await expect.poll(seen).toBe(2);
});

test("a card, its terminal and two files: the terminal comes back with a click on its line, and after a project all is as it was", async ({ stage: { page, fake, screen, place } }) => {
  const over = (name: RegExp): Locator => page.getByRole("region", { name });
  const line = (name: RegExp): Locator => page.getByRole("button", { name });
  await inList(screen, /How should the roster page/).click();
  const card = screen.getByRole("article", { name: /How should the roster page/ });
  await card.getByRole("button", { name: "Open terminal" }).click();
  const terminal = over(/^Terminal AGNT-31 /);
  await expect(terminal).toBeVisible();
  // The keyboard is the agent's there.
  await terminal.click();
  await page.keyboard.press("Escape");
  await expect(terminal).toBeVisible();

  const body = card.frameLocator("iframe");
  await body.getByRole("link", { name: "limits.md" }).click();
  await expect(over(/^File limits\.md$/)).toContainText("Each agent's row gets one number");
  await expect(terminal).toBeHidden();
  await body.getByRole("link", { name: "README.md" }).click();
  await screen.getByRole("menu", { name: "README.md" }).getByRole("menuitem").nth(1).click();
  await expect(over(/^File README\.md$/)).toBeVisible();
  await expect(line(/^(Terminal|File) /)).toHaveText(["TerminalAGNT-31 Limits on the roster page", "Filelimits.md"]);

  await line(/^Terminal AGNT-31 /).click();
  await expect(terminal).toBeVisible();
  await expect(line(/^File /)).toHaveText(["Filelimits.md", "FileREADME.md"]);

  const before = fake.screenPopups("g-pomade");
  const at = await card.boundingBox();
  await terminal.getByRole("button", { name: "Open in project" }).click();
  await expect(page.locator("iframe[data-screen]")).toBeHidden();
  await expect(terminal).toBeHidden();
  await place.open("g-pomade");
  await expect(terminal).toBeVisible();
  expect(fake.screenPopups("g-pomade")).toEqual(before);
  expect(await card.boundingBox()).toEqual(at);

  // Clear closes all of it and stops nothing; the card brings it back.
  await screen.getByRole("button", { name: "Clear" }).click();
  await expect(terminal).toBeHidden();
  expect(fake.closedAgentTabs).toEqual([]);
  await screen.getByRole("button", { name: /^Waiting on you/ }).click();
  await inList(screen, /How should the roster page/).click();
  await expect(terminal).toBeVisible();
  await expect(line(/^File /)).toHaveCount(2);
});

test("what was beside a card goes with its answer, and the next card opens in its place", async ({ stage: { page, fake, screen } }) => {
  await inList(screen, /Which columns does the roster/).click();
  await screen.getByRole("button", { name: "Open terminal" }).click();
  await expect(page.getByRole("region", { name: /^Terminal / })).toBeVisible();
  const { main } = fake.screenPopups("g-pomade");
  await screen.getByRole("button", { name: "Keep three" }).click();
  await expect(screen.getByText("Answer sent", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Terminal / })).toBeHidden();
  await expect(screen.getByRole("article")).toHaveCount(1);
  expect(fake.screenPopups("g-pomade").main).not.toEqual(main);
  await screen.getByRole("button", { name: "Clear" }).click();
  await screen.getByRole("button", { name: /^Waiting on you/ }).click();
  await screen.getByRole("button", { name: /^Answered/ }).click();
  await inList(screen, /Which columns does the roster/).click();
  await expect(screen.getByRole("article", { name: /Which columns/ })).toBeVisible();
  expect(fake.screenPopups("g-pomade").beside).toEqual([]);
});

test("the Group Leader's terminal opens by itself, and a session that is in no tab is said to be so", async ({ stage: { page, fake, screen } }) => {
  await screen.getByRole("button", { name: "Open the Group Leader’s conversation" }).click();
  const terminal = page.getByRole("region", { name: "Terminal Group Leader" });
  await expect(terminal).toBeVisible();
  expect(fake.screenPopups("g-pomade")).toMatchObject({ main: { kind: "terminal", tabId: "tab-mate" }, card: null });
  await screen.getByRole("button", { name: "Clear" }).click();
  await expect(terminal).toBeHidden();

  fake.closeAgentTab("tab-agnt-31");
  await inList(screen, /How should the roster page/).click();
  await screen.getByRole("button", { name: "Open terminal" }).click();
  await expect(screen.getByText("Its session is not open in any tab.", { exact: true })).toBeVisible();
  await expect(screen.getByRole("complementary", { name: "Waiting on you" })).toBeVisible();
});

test("the Group Leader's row counts the group's cards that wait, with no screen open: put up, after a restart, answered, withdrawn", async ({ crew }) => {
  test.slow();
  const tabId = await atWork(crew);
  const own = { POMADE_TAB_ID: tabId };
  const waits = async (count?: number): Promise<void> => void (await expect.poll(() => crew.fake.groupRowCounts).toEqual(count === undefined ? {} : { [GROUP.id]: count }));
  const put = async (args: string[]): Promise<string> => /\((card-[a-z0-9-]+)\)/.exec((await crew.card(["emit", ...args], own)).stdout)?.[1] ?? "";
  const answer = (cardId: string, button: string) => crew.fake.callApi("cards.answer", { cardId, projectId: AGENT.projectId, revision: 1, button }, AS_CREW);
  const decision = await put(DECISION);
  const order = await put(ORDER);
  await waits(2);
  // One of the Owner's own agent is not the crew's.
  await crew.put(NOTE);
  await crew.restartWindow("run-2");
  await waits(2);

  expect(await answer(decision, "ask")).toMatchObject({ status: "answered" });
  await waits(1);
  const screen = await (await screenPlace(crew.page, crew.fake)).open(GROUP.id);
  await expect(screen.getByRole("button", { name: /^Waiting on you/ })).toHaveText("Waiting on you1");
  expect(await crew.card(["close", "--card-id", "order", "--reason", "It is ordered."], { POMADE_TAB_ID: crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId })).toMatchObject({ exitCode: 0 });
  await waits();
  await expect(screen.getByRole("button", { name: /^Waiting on you/ })).toHaveText("Waiting on you");
  expect(order).not.toBe("");
});
