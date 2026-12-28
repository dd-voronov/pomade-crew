// After a restart of Pomade the agent tabs of a project that was not opened since wait to come back: listed `exited`,
// with their sessions, and no agent in them. What Crew does with one, over its real backend.

import { expect, type FrameLocator, test as base } from "@playwright/test";

import { AGENT, AS_CREW, CREWMATE_SESSION, GROUP_LEADER_SESSION } from "./support/crew";
import { mateTabOf } from "./support/groupLeader";
import { aMoment } from "./support/pace";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, DECISION, NOTE, withCrewWindow } from "./support/window";

const GROUP = { id: "g-shop", name: "Shop" };

const test = base.extend<{ crew: CrewWindow }>({
  crew: async ({ page }, use) => withCrewWindow(page, use, undefined, { group: GROUP }),
});

const screenOf = async (crew: CrewWindow): Promise<FrameLocator> => (await screenPlace(crew.page, crew.fake)).open(GROUP.id);
/** The tabs that hold a session, as Pomade lists them. */
const tabsOf = (crew: CrewWindow, session: string) => crew.fake.agentTabs.filter(({ sessionId }) => sessionId === session);
const textsTo = (crew: CrewWindow, session: string): string[] => {
  const ids = tabsOf(crew, session).map(({ tabId }) => tabId);
  return crew.fake.sentAgentTexts.filter(({ tabId }) => ids.includes(tabId)).map(({ text }) => text);
};

/** Its agent takes a turn and ends it: each change of the tab has Crew try what still waits. */
async function takesATurn(crew: CrewWindow, session: string): Promise<void> {
  const [{ tabId } = { tabId: "" }] = tabsOf(crew, session);
  for (const state of ["working", "idle"] as const) crew.fake.updateAgentTab(tabId, { state });
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing more must come, and nothing shows that it did not
  await crew.page.waitForTimeout(1000);
}

/** A crewmate on its turn when Pomade quits; the key of its task. */
async function cutOff(crew: CrewWindow, meanwhile?: (tabId: string) => Promise<void>): Promise<string> {
  const { stdout } = await crew.crew(["start", "--title", "Add a timer", "--goal", "It ticks.", "--user-words", "Give them a clock!"]);
  const tabId = crew.fake.agentTabs.at(-1)?.tabId ?? "";
  crew.fake.updateAgentTab(tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  await meanwhile?.(tabId);
  await crew.restartWindow("run-2");
  expect(tabsOf(crew, CREWMATE_SESSION)).toEqual([expect.objectContaining({ state: "exited" })]);
  return /\b[A-Z0-9]{2,4}-1\b/.exec(stdout)?.[0] ?? "";
}

test("Open in project brings a crewmate's waiting tab back with its project, and the crewmate gets nothing until it is continued", async ({ crew }) => {
  test.slow();
  const key = await cutOff(crew);
  crew.fake.setActiveProject("bakery");
  // An agent's message, not the Owner's: it lifts no hold.
  expect(await crew.crew(["send", key, "Use 20 seconds."])).toMatchObject({ exitCode: 0 });

  const screen = await screenOf(crew);
  await screen.getByRole("button", { name: /^Add a timer, QuizLab, Cut off when Pomade quit$/ }).click();
  const task = screen.getByRole("region", { name: /^Task: / });
  await aMoment(crew.page);
  await task.getByRole("button", { name: "Open in project" }).click();
  const [{ tabId } = { tabId: "" }] = tabsOf(crew, CREWMATE_SESSION);
  await expect.poll(() => crew.fake.focusedAgentTabs).toEqual([tabId]);
  expect(crew.fake.activeProject.id).toBe(AGENT.projectId);
  expect(tabsOf(crew, CREWMATE_SESSION)).toEqual([expect.objectContaining({ tabId, state: "idle" })]);
  await expect(task.getByText("Cut off when Pomade quit")).toBeVisible();
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come, and nothing shows that it did not
  await crew.page.waitForTimeout(1500);
  expect(crew.fake.sentAgentTexts).toEqual([]);

  await task.getByRole("button", { name: "Continue", exact: true }).click();
  await expect.poll(() => textsTo(crew, CREWMATE_SESSION)).toEqual([expect.stringContaining("check what already took effect"), expect.stringContaining("Use 20 seconds.")]);
  await takesATurn(crew, CREWMATE_SESSION);
  expect(textsTo(crew, CREWMATE_SESSION)).toHaveLength(2);
  expect(crew.fake.openedAgentTabs).toEqual([]);
});

for (const from of ["its card", "its task"] as const) {
  test(`the terminal of a crewmate that was cut off opens from ${from}, and the crewmate gets nothing until it is continued`, async ({ crew }) => {
    test.slow();
    await cutOff(crew, async (tabId) => void (await crew.card(["emit", ...NOTE], { POMADE_TAB_ID: tabId })));
    const screen = await screenOf(crew);
    const itself = screen.getByRole("button", { name: /^Add a timer, QuizLab, Cut off when Pomade quit$/ });
    const task = screen.getByRole("region", { name: /^Task: / });
    const card = screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: /new storefront header/ });
    await (from === "its card" ? card : itself).click();
    await aMoment(crew.page);
    await (from === "its card" ? screen.getByRole("article") : task).getByRole("button", { name: "Open terminal" }).click();
    const [{ tabId } = { tabId: "" }] = tabsOf(crew, CREWMATE_SESSION);
    await expect.poll(() => crew.fake.screenPopups(GROUP.id).beside).toEqual([{ kind: "terminal", tabId }]);
    // Pomade brings a tab that waits back when a popup shows it; the fake host does not.
    crew.fake.updateAgentTab(tabId, { state: "idle" });
    // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come, and nothing shows that it did not
    await crew.page.waitForTimeout(1500);
    expect(crew.fake.sentAgentTexts).toEqual([]);

    await screen.getByRole("button", { name: "Clear" }).click();
    await itself.click();
    await expect(task.getByText("Cut off when Pomade quit")).toBeVisible();
    await aMoment(crew.page);
    await task.getByRole("button", { name: "Continue", exact: true }).click();
    await expect.poll(() => textsTo(crew, CREWMATE_SESSION)).toEqual([expect.stringContaining("check what already took effect")]);
    expect(crew.fake.openedAgentTabs).toEqual([]);
  });
}

test("the terminal of the Group Leader's waiting session opens from its own card, and nothing is sent to it", async ({ crew }) => {
  test.slow();
  const before = await screenOf(crew);
  await before.getByRole("textbox", { name: "Message the Group Leader" }).fill("Hello");
  await before.getByRole("button", { name: "Send" }).click();
  const written = await mateTabOf(crew, GROUP.id);
  crew.fake.updateAgentTab(written, { sessionId: GROUP_LEADER_SESSION, state: "working" }, "first");
  expect(await crew.card(["emit", "--id", "plan", ...DECISION.slice(DECISION.indexOf("--title"))], { POMADE_TAB_ID: written, POMADE_PROJECT_ID: "__workspace__" })).toMatchObject({ exitCode: 0 });
  crew.fake.updateAgentTab(written, { state: "idle" });
  await crew.restartWindow("run-2");
  expect(tabsOf(crew, GROUP_LEADER_SESSION)).toEqual([expect.objectContaining({ state: "exited" })]);

  const screen = await screenOf(crew);
  await screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: /flour supplier/ }).click();
  await screen.getByRole("article", { name: /flour supplier/ }).getByRole("button", { name: "Open terminal" }).click();
  const [{ tabId } = { tabId: "" }] = tabsOf(crew, GROUP_LEADER_SESSION);
  await expect.poll(() => crew.fake.screenPopups(GROUP.id).beside).toEqual([{ kind: "terminal", tabId }]);
  expect(textsTo(crew, GROUP_LEADER_SESSION)).toEqual([]);
});

test("the Owner's answer to a crewmate that was cut off brings it back in its own tab, and is sent once", async ({ crew }) => {
  test.slow();
  await cutOff(crew, async (tabId) => void (await crew.card(["emit", ...DECISION], { POMADE_TAB_ID: tabId })));
  const screen = await screenOf(crew);
  await screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: /flour supplier/ }).click();
  await screen.frameLocator("article iframe").getByText("Old Mill Flour").click();
  await screen.getByRole("button", { name: "Go with these" }).click();
  const answers = (): string[] => textsTo(crew, CREWMATE_SESSION).filter((text) => text.includes("Go with these"));
  await expect.poll(answers).toHaveLength(1);
  await takesATurn(crew, CREWMATE_SESSION);
  expect(answers()).toHaveLength(1);
  expect(tabsOf(crew, CREWMATE_SESSION)).toHaveLength(1);
  expect(crew.fake.openedAgentTabs).toEqual([]);
});

test("Open agent brings the writer's waiting tab back, and the answer kept for it is sent then, once", async ({ crew }) => {
  await crew.put(DECISION);
  crew.fake.setAgentWaitingToComeBack(AGENT.tabId, true);
  await crew.panel.getByRole("button", { name: /flour supplier/ }).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  const card = crew.tab().getByRole("article", { name: /flour supplier/ });
  await crew.tab().frameLocator("article iframe").getByText("Old Mill Flour").click();
  await card.getByRole("button", { name: "Go with these" }).click();
  await expect(card.getByText(/^Not delivered yet/)).toHaveText("Not delivered yet. The agent is not running. It is sent when its session is resumed.");
  expect(crew.fake.sentAgentTexts).toEqual([]);
  expect(tabsOf(crew, AGENT.sessionId)).toEqual([expect.objectContaining({ state: "exited" })]);

  await aMoment(crew.page);
  await card.getByRole("button", { name: "Open agent" }).click();
  await expect.poll(() => crew.fake.focusedAgentTabs).toEqual([AGENT.tabId]);
  await expect.poll(() => textsTo(crew, AGENT.sessionId)).toEqual([expect.stringContaining("Go with these")]);
  await expect(card.getByText("Delivered to the agent")).toBeVisible();
  await takesATurn(crew, AGENT.sessionId);
  expect(textsTo(crew, AGENT.sessionId)).toHaveLength(1);
  expect(crew.fake.openedAgentTabs).toEqual([]);
});

test("Open agent brings the writer's project to the front with its waiting tab", async ({ crew }) => {
  const cardId = await crew.put(NOTE);
  crew.fake.setAgentWaitingToComeBack(AGENT.tabId, true);
  crew.fake.setActiveProject("bakery");
  expect(await crew.fake.callApi("cards.openAgent", { projectId: AGENT.projectId, cardId }, AS_CREW)).toEqual({ status: "opened", tabId: AGENT.tabId });
  expect(crew.fake.activeProject.id).toBe(AGENT.projectId);
  expect(tabsOf(crew, AGENT.sessionId)).toEqual([expect.objectContaining({ tabId: AGENT.tabId, state: "idle" })]);
  expect(crew.fake.openedAgentTabs).toEqual([]);
});

test("the Group Leader's waiting session comes back in its own tab with the Owner's message, and no second one is opened", async ({ crew }) => {
  test.slow();
  const tell = async (screen: FrameLocator, text: string): Promise<void> => {
    await screen.getByRole("textbox", { name: "Message the Group Leader" }).fill(text);
    await screen.getByRole("button", { name: "Send" }).click();
  };
  const before = await screenOf(crew);
  await tell(before, "Hello");
  const mates = () => crew.fake.agentTabs.filter(({ groupId }) => groupId === GROUP.id);
  await expect.poll(mates).toHaveLength(1);
  crew.fake.updateAgentTab(mates()[0]?.tabId ?? "", { sessionId: GROUP_LEADER_SESSION, state: "working" }, "first");
  crew.fake.updateAgentTab(mates()[0]?.tabId ?? "", { state: "idle" });
  // Crew has heard that its turn is over: nothing of it is cut off.
  await expect(before.getByText("idle", { exact: true })).toBeVisible();

  await crew.restartWindow("run-2");
  const [{ tabId } = { tabId: "" }] = mates();
  expect(mates()).toEqual([expect.objectContaining({ state: "exited", sessionId: GROUP_LEADER_SESSION })]);
  const screen = await screenOf(crew);
  await expect(screen.getByText("not running")).toBeVisible();
  await tell(screen, "What is new?");
  await expect.poll(() => textsTo(crew, GROUP_LEADER_SESSION)).toEqual([expect.stringMatching(/What is new\?$/)]);
  await takesATurn(crew, GROUP_LEADER_SESSION);
  expect(textsTo(crew, GROUP_LEADER_SESSION)).toHaveLength(1);
  expect(mates()).toEqual([expect.objectContaining({ tabId, state: "idle" })]);
  expect(crew.fake.openedAgentTabs).toEqual([]);
});
