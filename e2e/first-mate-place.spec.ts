// The first mate's screen in Pomade's full-screen place: opened by the Host API, over the whole area, and as it was left
// when the Owner comes back from a project.

import { expect, type FrameLocator, type Locator, test as base } from "@playwright/test";

import type { CardTimes } from "../src/cards/times";
import { AGENT, CREWMATE_SESSION } from "./support/crew";
import { type MateStage, withMateStage } from "./support/mateStage";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, DECISION, withCrewWindow } from "./support/window";

const GROUP = { id: "g-shop", name: "Shop" };

const test = base.extend<{ stage: MateStage; crew: CrewWindow }>({
  stage: async ({ page }, use) => withMateStage(page, { inScreen: true }, use),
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
  await place?.leave();
  await expect(page.locator("iframe[data-screen]")).toBeHidden();

  await place?.open("g-pomade");
  await expect(screen.locator("html[data-first]")).toHaveCount(1);
  await expect(screen.getByRole("textbox", { name: "Anything to add?" })).toHaveValue("Keep the name wide.");
  await expect(screen.getByRole("region", { name: /^Terminal: Read the roster from Crew$/ })).toBeVisible();
  // It has the keyboard.
  await page.keyboard.press("Escape");
  await expect(screen.getByRole("region", { name: /^Terminal: / })).toBeHidden();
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
