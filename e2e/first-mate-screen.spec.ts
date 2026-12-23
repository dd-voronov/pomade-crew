// The first mate's screen: over Crew's real backend for what it reads, answers and does, and over a scripted one
// (`support/mateStage.ts`) for every state a crewmate can be in and for the first mate, which this backend may not have.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type FrameLocator, type Locator, type Page, test as base } from "@playwright/test";

import type { CardTimes } from "../src/cards/times";
import { openBakery, startInBakery } from "./support/bakery";
import { AGENT, CREWMATE_SESSION, SECOND_SESSION } from "./support/crew";
import { type MateStage, type StageOptions, type StageTask, withMateStage } from "./support/mateStage";
import { aMoment } from "./support/pace";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, DECISION, NOTE, ORDER, withCrewWindow } from "./support/window";

const test = base.extend<{ options: StageOptions; stage: MateStage; crew: CrewWindow }>({
  options: [{}, { option: true }],
  stage: async ({ page, options }, use) => withMateStage(page, options, use),
  crew: async ({ page }, use) => withCrewWindow(page, use, openBakery, { group: GROUP }),
});

const GROUP = { id: "g-shop", name: "Shop" };

/** What Pomade draws is drawn anew with each change, and has no box in between. */
const boxOf = async (locator: Locator) => {
  let box = await locator.boundingBox();
  await expect(async () => expect((box ??= await locator.boundingBox())).not.toBeNull()).toPass();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
};
const crewmate = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("list", { name: "Crew" }).getByRole("button", { name });
const card = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("article", { name });
const waiting = (screen: FrameLocator): Locator => screen.getByRole("complementary", { name: "Waiting on you" });
const listButton = (screen: FrameLocator): Locator => screen.getByRole("button", { name: /^Waiting on you/ });
const inList = (screen: FrameLocator, name: RegExp): Locator => waiting(screen).getByRole("button", { name });
const popup = (screen: FrameLocator, name: RegExp): Locator => screen.getByRole("region", { name });
/** One Pomade draws over the screen, open: a terminal or a file. */
const over = (page: Page, name: RegExp): Locator => page.getByRole("region", { name });

/** Three crewmates in one group: one at work, one with a decision up, one idle that left a note. */
async function threeAtWork(crew: CrewWindow): Promise<{ screen: FrameLocator; decision: string; order: string }> {
  const start = async (title: string, words: string): Promise<string> => {
    const before = new Set(crew.fake.agentTabs.map(({ tabId }) => tabId));
    expect(await crew.crew(["start", "--title", title, "--goal", `${title}, done.`, "--user-words", words])).toMatchObject({ exitCode: 0 });
    const tabId = crew.fake.agentTabs.find((tab) => !before.has(tab.tabId))?.tabId;
    if (tabId === undefined) throw new Error(`no tab of ${title}`);
    return tabId;
  };
  // One after another: they stand on the screen in the order they were started.
  const timer = await start("Add a timer", "Give them a clock!");
  const sound = await start("Play a sound", "Make it cheer.");
  const scores = await start("Keep the scores", "Who is the best?");
  crew.fake.updateAgentTab(timer, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  crew.fake.updateAgentTab(sound, { sessionId: SECOND_SESSION, state: "idle" }, "first");
  crew.fake.updateAgentTab(scores, { sessionId: "c-3", state: "idle" }, "first");
  expect(await crew.task(["progress", "Wrote the timer.", "--plan-json", '[{"label":"Write it","short":"Write","state":"done"},{"label":"Test it","short":"Tests","state":"current"}]'], timer)).toMatchObject({ exitCode: 0 });
  const put = async (args: string[], tabId: string): Promise<string> => /\((card-[a-z0-9-]+)\)/.exec((await crew.card(["emit", ...args], { POMADE_TAB_ID: tabId })).stdout)?.[1] ?? "";
  const order = await put(ORDER, scores);
  await put(NOTE, timer);
  const decision = await put(DECISION, sound);
  return { screen: await openScreen(crew), decision, order };
}

const openScreen = async ({ page, fake }: CrewWindow): Promise<FrameLocator> => (await screenPlace(page, fake)).open(GROUP.id);

/** Files a task nobody has started; answers its key. */
async function fileTask(crew: CrewWindow, title: string, ...more: string[]): Promise<string> {
  const { stdout } = await crew.crew(["create", "--title", title, "--goal", `${title}, done.`, ...more]);
  const key = /Planned ([A-Z0-9]+-\d+) /.exec(stdout)?.[1];
  if (key === undefined) throw new Error(`not filed: ${stdout}`);
  return key;
}

test("a group with three tasks shows each with its state, and a task card tells of one", async ({ crew }) => {
  // Three starts, each with a worktree and its files.
  test.slow();
  const { screen } = await threeAtWork(crew);
  await expect(screen.getByRole("heading", { name: "Shop" })).toBeVisible();
  await expect(screen.getByText("1 working · 3 in the crew")).toBeVisible();
  await expect(crewmate(screen, /^Add a timer, QuizLab, Working$/)).toContainText("QuizLab · Wrote the timer.");
  await expect(crewmate(screen, /^Play a sound, QuizLab, Needs your decision$/)).toBeVisible();
  await expect(crewmate(screen, /^Keep the scores, QuizLab, Needs your decision$/)).toBeVisible();
  await expect(listButton(screen)).toHaveText("Waiting on you3");

  await crewmate(screen, /^Add a timer/).click();
  const task = popup(screen, /^Task: /);
  await expect(task.getByRole("listitem")).toHaveText(["Write it", "Test it"]);
  await expect(task.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
  await expect(task.getByText("“Give them a clock!”")).toBeVisible();
  await expect(task.getByText(/^Started today/)).toBeVisible();
  // No Agents app runs: the card says so.
  await expect(task.getByText("The Agents app does not tell")).toHaveCount(2);

  // The turn is over: the crewmate is idle, and the screen follows by itself.
  const timer = crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId ?? "";
  crew.fake.updateAgentTab(timer, { state: "idle" });
  await expect(task.getByText("Idle", { exact: true })).toBeVisible();
  await task.getByRole("button", { name: "Open in project" }).click();
  await expect.poll(() => crew.fake.focusedAgentTabs).toEqual([timer]);
  await expect(screen.getByRole("alert")).toHaveCount(0);

  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(task.getByText("Stopped by you")).toBeVisible();
  expect(crew.fake.agentTabs.some(({ tabId }) => tabId === timer)).toBe(false);
});

test("a crewmate is paused and sent on from its task card, and after a restart Continue all sends on the one cut off alone", async ({ crew }) => {
  // Three starts, each with a worktree and its files.
  test.slow();
  let { screen } = await threeAtWork(crew);
  const tabOf = (sessionId: string): string => crew.fake.agentTabs.find((tab) => tab.sessionId === sessionId)?.tabId ?? "";
  const sentTo = (tabId: string): string[] => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text);
  const timer = tabOf(CREWMATE_SESSION);

  await crewmate(screen, /^Add a timer/).click();
  const task = () => popup(screen, /^Task: /);
  await task().getByRole("button", { name: "Pause", exact: true }).click();
  await expect(task().getByText("Pausing after this step")).toBeVisible();
  await expect(task().getByRole("button", { name: "Pause", exact: true })).toBeDisabled();
  await expect.poll(() => sentTo(timer)).toEqual([expect.stringContaining("This task is paused.")]);
  crew.fake.updateAgentTab(timer, { state: "idle" });
  await expect(task().getByText("Paused by you")).toBeVisible();
  await aMoment(crew.page);
  await task().getByRole("button", { name: "Continue", exact: true }).click();
  await expect.poll(() => sentTo(timer).at(-1)).toContain("The pause is over.");
  crew.fake.updateAgentTab(timer, { state: "working" });
  await expect(task().getByText("Working", { exact: true })).toBeVisible();
  await expect(screen.getByRole("alert")).toHaveCount(0);

  // The second is paused as Pomade quits, the first is on its turn.
  const sound = tabOf(SECOND_SESSION);
  crew.fake.updateAgentTab(sound, { state: "working" });
  await screen.getByRole("button", { name: "Clear" }).click();
  await crewmate(screen, /^Play a sound, QuizLab, Working$/).click();
  await task().getByRole("button", { name: "Pause", exact: true }).click();
  await expect(task().getByText("Pausing after this step")).toBeVisible();
  await crew.restartWindow("run-2");
  screen = await openScreen(crew);
  const bar = screen.getByRole("region", { name: "Cut off" });
  await expect(bar).toContainText("1 crewmate was cut off when Pomade quit.");
  await expect(crewmate(screen, /^Add a timer, QuizLab, Cut off when Pomade quit$/)).toBeVisible();
  await expect(crewmate(screen, /^Play a sound, QuizLab, Paused by you$/)).toBeVisible();
  await bar.getByRole("button", { name: "Continue all" }).click();
  await expect(bar).toBeHidden();
  expect(crew.fake.openedAgentTabs).toEqual([]);
  expect(crew.fake.agentTabs.filter(({ sessionId }) => sessionId === CREWMATE_SESSION)).toEqual([expect.objectContaining({ state: "idle" })]);
  await expect(crewmate(screen, /^Play a sound, QuizLab, Paused by you$/)).toBeVisible();
});

test("a project without git takes work once it is opened in the Group popup, and the next task waits for its folder", async ({ crew }) => {
  const screen = await openScreen(crew);
  expect(await startInBakery(crew, "Draw the menu")).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Bakery is read-only for the crew.") });
  await screen.getByRole("button", { name: "Group" }).click();
  const choice = popup(screen, /^Group: /).getByRole("combobox", { name: "Bakery" });
  await expect(choice).toHaveValue("read-only");
  await expect(popup(screen, /^Group: /).getByRole("combobox", { name: "QuizLab" })).toHaveValue("open");
  await choice.selectOption("Open for work, in the folder");
  await expect(choice).toBeEnabled();
  await expect(choice).toHaveValue("open");

  expect(await startInBakery(crew, "Draw the menu")).toMatchObject({ exitCode: 0 });
  expect(await startInBakery(crew, "Print the menu")).toMatchObject({ exitCode: 0 });
  await screen.getByRole("button", { name: "Clear" }).click();
  await expect(crewmate(screen, /^Draw the menu, Bakery, /)).toBeVisible();
  const waits = crewmate(screen, /^Print the menu, Bakery, Waits for its turn$/);
  await expect(waits).toContainText('"Draw the menu" has the project\'s folder until its task closes');
  await waits.click();
  await expect(popup(screen, /^Task: /).getByText("Not started", { exact: true })).toBeVisible();

  // One that waits on another task says on which; one nobody asked to start is not of the crew.
  const first = await fileTask(crew, "Write the quiz");
  await fileTask(crew, "Test the quiz", "--start-policy", "when-ready", "--blocked-by", first);
  await screen.getByRole("button", { name: "Clear" }).click();
  await expect(crewmate(screen, /^Test the quiz, QuizLab, Waits for its turn$/)).toContainText(`starts once ${first} is done`);
  await expect(crewmate(screen, /^Write the quiz/)).toHaveCount(0);
});

test("GROUP.md is made, changed and saved in the Group popup; a change made meanwhile is shown beside the Owner's text, and neither is lost", async ({ crew }) => {
  const screen = await openScreen(crew);
  const file = join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "GROUP.md");
  await screen.getByRole("button", { name: "Group" }).click();
  const group = popup(screen, /^Group: /);
  await expect(group.getByText("There is no GROUP.md yet.")).toBeVisible();
  await group.getByRole("button", { name: "Write it" }).click();
  const editor = group.getByRole("textbox", { name: "GROUP.md" });
  await expect(editor).toHaveValue(/^# Shop\n/);
  await editor.fill("## Agreed\n\n- Ship on Fridays.\n");
  await group.getByRole("button", { name: "Save" }).click();
  await expect(group.getByRole("listitem").filter({ hasText: "Ship on Fridays." })).toBeVisible();
  expect(await readFile(file, "utf8")).toBe("## Agreed\n\n- Ship on Fridays.\n");

  await group.getByRole("button", { name: "Edit" }).click();
  await editor.fill("## Agreed\n\n- Ship on Mondays.\n");
  const theirs = "## Agreed\n\n- Ship on Fridays.\n- Bake at six.\n";
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, theirs);
  await group.getByRole("button", { name: "Save" }).click();
  await expect(group.getByRole("alert")).toContainText("GROUP.md was changed while you wrote");
  await expect(group.getByRole("region", { name: "The text there is now" })).toContainText("Bake at six.");
  await expect(editor).toHaveValue("## Agreed\n\n- Ship on Mondays.\n");
  await expect(editor).toBeInViewport({ ratio: 0.5 });
  expect(await readFile(file, "utf8")).toBe(theirs);

  await editor.fill("## Agreed\n\n- Ship on Mondays.\n- Bake at six.\n");
  await group.getByRole("button", { name: "Save mine over it" }).click();
  await expect(group.getByRole("listitem").filter({ hasText: "Ship on Mondays." })).toBeVisible();
  await expect(group.getByRole("alert")).toHaveCount(0);
  expect(await readFile(file, "utf8")).toBe("## Agreed\n\n- Ship on Mondays.\n- Bake at six.\n");
});

test("a card is answered in the popup and the next one opens; one that was left is as it was", async ({ crew }) => {
  // Three starts, each with a worktree and its files.
  test.slow();
  const { screen, decision, order } = await threeAtWork(crew);
  const body = screen.frameLocator("article iframe");

  // Left with an answer half given, words and all, and read half through.
  await inList(screen, /January order/).click();
  await expect(card(screen, /January order/)).toBeVisible();
  await body.getByText("Grain & Co").click();
  await screen.getByRole("textbox", { name: "Anything to add?" }).fill("Mondays are bad.");
  const scrolled = card(screen, /January order/).getByRole("region").first();
  await scrolled.evaluate((element) => element.scrollTo(0, 60));
  await screen.getByRole("button", { name: "Put aside" }).click();
  await expect(card(screen, /January order/)).toBeHidden();
  await expect(crewmate(screen, /^Add a timer/)).toBeVisible();

  await inList(screen, /flour supplier/).click();
  await expect(screen.getByText("1 / 3")).toBeVisible();
  await body.getByText("Old Mill Flour").click();
  await screen.getByRole("button", { name: "Go with these" }).click();
  await expect(screen.getByText("Answer sent", { exact: true })).toBeVisible();
  await expect.poll(async () => (await crew.saved(decision)).state).toBe("answered");
  // The one after it came in its place.
  await expect(screen.getByRole("article")).toHaveCount(1);
  await expect(card(screen, /flour supplier/)).toBeHidden();
  await expect(screen.getByText("1 / 2")).toBeVisible();
  await expect(listButton(screen)).toHaveText("Waiting on you2");

  await inList(screen, /January order/).click();
  await expect(body.getByRole("radio", { name: "Grain & Co" })).toBeChecked();
  await expect(screen.getByRole("textbox", { name: "Anything to add?" })).toHaveValue("Mondays are bad.");
  expect(await scrolled.evaluate((element) => element.scrollTop)).toBe(60);
  expect((await crew.saved(order)).state).toBe("open");

  await waiting(screen).getByRole("button", { name: "Answered 1" }).click();
  await inList(screen, /flour supplier/).click();
  await expect(card(screen, /flour supplier/)).toContainText("Go with these");
});

test("a card's time in front of the Owner counts in the popup, and not while another card is there", async ({ crew }) => {
  // Three starts, each with a worktree and its files.
  test.slow();
  const { screen, decision, order } = await threeAtWork(crew);
  const reviewing = async (cardId: string): Promise<number> =>
    ((await crew.fake.callApi("cards.read", { projectId: AGENT.projectId, cardId })) as unknown as { times: CardTimes }).times.reviewing ?? -1;
  await inList(screen, /flour supplier/).click();
  await screen.getByRole("heading", { name: /flour supplier/ }).hover();
  // A frame tells of its time every five seconds.
  const told = { timeout: 20_000 };
  await expect.poll(() => reviewing(decision), told).toBeGreaterThan(0);
  expect(await reviewing(order)).toBe(0);

  await screen.getByRole("button", { name: "Next card" }).click();
  await expect(card(screen, /flour supplier/)).toBeHidden();
  await inList(screen, /January order/).click();
  await screen.getByRole("heading", { name: /January order/ }).hover();
  await expect.poll(() => reviewing(order), told).toBeGreaterThan(0);
  const before = await reviewing(decision);
  const other = await reviewing(order);
  await expect.poll(() => reviewing(order), told).toBeGreaterThan(other);
  expect(await reviewing(decision)).toBe(before);
});

test("a crewmate has no button in it; resting on it, by pointer or keyboard, shows its summary", async ({ stage: { screen, page } }) => {
  const paused = crewmate(screen, /^Read the roster from Crew, Pm-Crew, Paused by you$/);
  await expect(paused.getByRole("button")).toHaveCount(0);
  await paused.hover();
  const summary = screen.getByRole("tooltip");
  await expect(summary).toContainText("CREW-13");
  for (const words of ["Paused by you", "Pm-Crew", "stopped after changing 4 files", "Opus", "Normal"]) await expect(summary).toContainText(words);
  await listButton(screen).hover();
  await expect(summary).toBeHidden();

  await crewmate(screen, /^Comments on a card/).focus();
  await page.keyboard.press("Tab");
  await expect(summary).toContainText("AGNT-31");
  await page.keyboard.press("Escape");
  await expect(summary).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(popup(screen, /^Task: AGNT-31/)).toBeVisible();
  await expect(summary).toBeHidden();
});

test("Stop asks once, and Esc takes the question back; it ends a crewmate in a turn, and says why when it could not", async ({ stage: { screen, page, asked, tasks } }) => {
  await crewmate(screen, /^Limits on the roster page/).click();
  const task = popup(screen, /^Task: AGNT-31/);
  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(task.getByText("Stop AGNT-31 now?")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(task.getByText("Stop AGNT-31 now?")).toBeHidden();
  expect(asked.filter(({ method }) => method === "tasks.stop")).toEqual([]);
  await aMoment(page);
  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await task.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(task.getByText("Stopped by you")).toBeVisible();
  await expect(task.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(crewmate(screen, /^Limits on the roster page, Pm-Agents, Stopped by you$/)).toBeVisible();

  const stop = async (): Promise<void> => {
    await aMoment(page);
    await screen.getByRole("button", { name: "Stop", exact: true }).click();
    await screen.getByRole("button", { name: "Stop", exact: true }).click();
  };
  const stays = (answer: NonNullable<StageTask["stays"]>) => tasks.filter(({ task: { key } }) => key === "CREW-12").forEach((task) => (task.stays = answer));
  stays({ status: "refused", refusal: "for an agent", why: "working" });
  await crewmate(screen, /^Comments on a card, Pm-Crew, Working$/).click();
  await stop();
  await expect(screen.getByRole("alert")).toHaveText("CREW-12 was not stopped: its turn did not end in time. Press Stop again, or Esc in its terminal.");
  stays({ status: "refused", refusal: "for an agent", why: "draft", paused: true });
  await stop();
  await expect(screen.getByRole("alert")).toContainText("CREW-12 is paused, but its session is still open: its input box holds text you have not sent.");
  await screen.getByRole("button", { name: "Close", exact: true }).click();

  await crewmate(screen, /^Interrupt call for agents, Pomade, Working$/).click();
  await stop();
  await expect(popup(screen, /^Task: POM-399/).getByText("Stopped by you")).toBeVisible();
  await expect(screen.getByRole("alert")).toHaveCount(0);
});

test("a crewmate is paused and goes on from its task card", async ({ stage: { screen, asked } }) => {
  await crewmate(screen, /^Comments on a card/).click();
  const task = popup(screen, /^Task: CREW-12/);
  await expect(task.getByText("71% · 142k")).toBeVisible();
  await expect(task.getByText("about $6.40")).toBeVisible();
  await expect(task.getByText("Opus 5.6, medium effort")).toBeVisible();
  await task.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(task.getByText("Pausing after this step")).toBeVisible();
  await expect(screen.getByText("2 working · 6 in the crew")).toBeVisible();
  await screen.getByRole("button", { name: "Close", exact: true }).click();

  await crewmate(screen, /^Read the roster from Crew/).click();
  await popup(screen, /^Task: CREW-13/).getByRole("button", { name: "Continue", exact: true }).click();
  await expect(popup(screen, /^Task: CREW-13/).getByText("Working", { exact: true })).toBeVisible();
  expect(asked).toEqual([
    { method: "tasks.pause", params: { projectId: "crew", task: "t-crew-12" } },
    { method: "tasks.continue", params: { projectId: "crew", task: "t-crew-13" } },
  ]);
});

test.describe(() => {
  test.use({ options: { queue: true } });

  test("a task that waits for its turn says for what, and has nobody to pause or stop", async ({ stage: { screen } }) => {
    await expect(crewmate(screen, /^Print the week, Pm-Planner, Waits for its turn$/)).toContainText('PLAN-2 "Week view loads slowly" has the project\'s folder');
    await expect(crewmate(screen, /^Show both attempts in the notice/)).toContainText("starts once RUN-8 is done");
    await crewmate(screen, /^Print the week/).click();
    const task = popup(screen, /^Task: PLAN-3/);
    for (const name of ["Pause", "Stop", "Open in project", "Open terminal"]) await expect(task.getByRole("button", { name, exact: true })).toBeDisabled();
  });
});

test("the list gives way to what opens beside a card, and only a press brings it back; each card keeps its popups", async ({ stage: { screen, page } }) => {
  await inList(screen, /How should the roster page/).click();
  await screen.getByRole("button", { name: "Open terminal" }).click();
  const terminal = over(page, /^Terminal AGNT-31 Limits on the roster page$/);
  await expect(terminal).toBeVisible();
  await expect(waiting(screen)).toBeHidden();
  await expect(listButton(screen)).toHaveAttribute("aria-expanded", "false");

  await screen.getByRole("button", { name: "Next card" }).click();
  await expect(card(screen, /Runner retries/)).toBeVisible();
  await expect(terminal).toBeHidden();
  await expect(waiting(screen)).toBeHidden();
  await screen.getByRole("button", { name: "Clear" }).click();
  await expect(waiting(screen)).toBeHidden();
  await listButton(screen).click();
  await expect(waiting(screen)).toBeVisible();

  await inList(screen, /How should the roster page/).click();
  await expect(terminal).toBeVisible();
  // Esc closes what is beside, then the card.
  await page.keyboard.press("Escape");
  await expect(terminal).toBeHidden();
  await expect(card(screen, /How should the roster page/)).toBeVisible();
  // From within the card's body too.
  await screen.frameLocator("article iframe").getByText("A number in each agent's row").click();
  await page.keyboard.press("Escape");
  await expect(card(screen, /How should the roster page/)).toBeHidden();
});

test("two popups share the room by the divider, swap by a drag of a head, and one covers the other", async ({ stage: { screen, page, asked } }) => {
  await inList(screen, /How should the roster page/).click();
  await screen.getByRole("button", { name: "Open terminal" }).click();
  const left = card(screen, /How should the roster page/);
  const terminal = over(page, /^Terminal /);
  const divider = page.getByRole("separator");
  await expect(divider).toBeVisible();
  await expect.poll(async () => (await boxOf(left)).width).toBeGreaterThan(500);
  const before = await boxOf(left);
  const at = await boxOf(divider);
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  // Over the card's body, which is a frame of its own.
  await page.mouse.move(at.x - 60, at.y + 200, { steps: 5 });
  await page.mouse.move(at.x - 100, at.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round(before.width - (await boxOf(left)).width)).toBeGreaterThan(90);

  await left.locator("iframe").evaluate((frame) => void (frame.dataset.first = ""));
  const head = await boxOf(terminal.getByText("Terminal", { exact: true }));
  await page.mouse.move(head.x + 90, head.y + 8);
  await page.mouse.down();
  await page.mouse.move(head.x - 300, head.y + 8, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await boxOf(terminal)).x < (await boxOf(left)).x).toBe(true);
  // By the card's own head it goes back.
  const own = await boxOf(left.locator("header").first());
  await page.mouse.move(own.x + 4, own.y + 8);
  await page.mouse.down();
  await page.mouse.move(own.x - 350, own.y + 8, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await boxOf(left)).x < (await boxOf(terminal)).x).toBe(true);
  // The card's body is the same frame: nothing in it was lost.
  await expect(left.locator("iframe[data-first]")).toHaveCount(1);

  await left.getByRole("button", { name: "Whole area" }).click();
  await expect(terminal).toBeHidden();
  await expect.poll(async () => (await boxOf(left)).width).toBeGreaterThan(900);
  await page.keyboard.press("Escape");
  await expect(terminal).toBeVisible();

  await terminal.getByRole("button", { name: "Expand" }).click();
  await expect(left).toBeHidden();
  await page.mouse.move(5, 5);
  await expect.poll(() => asked.some(({ method, params }) => method === "cards.review" && (params as { over: boolean }).over)).toBe(true);
  await expect.poll(async () => (await boxOf(terminal)).width).toBeGreaterThan(900);
  await terminal.getByRole("button", { name: "Back beside" }).click();
  await expect.poll(async () => (await boxOf(terminal)).width).toBeLessThan(800);
  await expect(left.locator("iframe[data-first]")).toHaveCount(1);
});

test("a card held still in a drag goes back to its place, follows the pointer again, and is not left aside when its end is not told", async ({ stage: { screen, page } }) => {
  await inList(screen, /How should the roster page/).click();
  await screen.getByRole("button", { name: "Open terminal" }).click();
  await expect(over(page, /^Terminal /)).toBeVisible();
  const left = card(screen, /How should the roster page/);
  await expect.poll(async () => (await boxOf(left)).width).toBeLessThan(700);
  const { x, y } = await boxOf(left);
  const shift = async () => Math.round((await boxOf(left)).x - x);
  await page.mouse.move(x + 14, y + 14);
  await page.mouse.down();
  await page.mouse.move(x + 114, y + 14, { steps: 4 });
  await expect.poll(shift).toBe(100);
  // As when the pointer goes on over Pomade's popup and this frame hears no more of it.
  await expect.poll(shift).toBe(0);
  await page.mouse.move(x + 134, y + 14);
  await expect.poll(shift).toBe(120);
  // The button was let go there: the next the frame hears is a pointer with nothing pressed.
  await left.locator("header").evaluate((head) => void head.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 1, buttons: 0, clientX: 700 })));
  await expect.poll(shift).toBe(0);
  await page.mouse.move(x + 500, y + 14);
  await page.mouse.up();
  await expect.poll(shift).toBe(0);
});

test("GROUP.md is drawn with its words in backticks as code", async ({ stage: { screen, page } }) => {
  await screen.getByRole("button", { name: "Group" }).click();
  const group = popup(screen, /^Group: /);
  await expect(group.locator("code")).toHaveText("pomade-kit");
  await expect(group.getByText("Every app is built on pomade-kit. Crew also needs")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("group.png") });
});

test("the card of a finished task has the task's key, and its terminal is off once no tab has its session", async ({ stage: { screen, page, tasks, fake, tell } }) => {
  for (const { task } of tasks.filter(({ task: { key } }) => key === "CREW-12")) task.status = "done";
  tell();
  await screen.getByRole("button", { name: /^Answered/ }).click();
  await inList(screen, /Cards keep their pictures/).click();
  const pictures = card(screen, /Cards keep their pictures/);
  await expect(pictures.getByRole("button", { name: "CREW-12 · Pm-Crew" })).toBeVisible();
  await expect(pictures.getByRole("button", { name: "Open terminal" })).toBeEnabled();
  fake.closeAgentTab("tab-crew-12");
  await expect(pictures.getByRole("button", { name: "Open terminal" })).toBeDisabled();
  await expect(pictures.getByRole("button", { name: "Open terminal" })).toHaveAttribute("title", "Its session is not open in any tab");
  await page.screenshot({ path: test.info().outputPath("answered.png") });
});

test("the empty ground around a popup closes it, and nothing of the popup does", async ({ stage: { screen, page } }) => {
  await crewmate(screen, /^Comments on a card/).click();
  const task = popup(screen, /^Task: /);
  await task.getByRole("heading", { name: "Steps" }).click();
  await expect(task).toBeVisible();
  const box = await boxOf(task);
  await page.mouse.click(box.x - 30, box.y + 200);
  await expect(task).toBeHidden();
  await expect(crewmate(screen, /^Comments on a card/)).toBeFocused();
});

test.describe(() => {
  test.use({ options: { restarted: true } });

  test("after a restart the bar counts who was cut off, and Continue all brings them back", async ({ stage: { screen, asked } }) => {
    const bar = screen.getByRole("region", { name: "Cut off" });
    await expect(bar).toContainText("2 crewmates were cut off when Pomade quit.");
    await expect(crewmate(screen, /Cut off when Pomade quit$/)).toHaveCount(2);
    await bar.getByRole("button", { name: "Continue all" }).click();
    await expect(bar).toBeHidden();
    await expect(crewmate(screen, /Working$/)).toHaveCount(2);
    expect(asked).toEqual([{ method: "tasks.continueAll", params: { group: "g-pomade" } }]);
  });
});

for (const [mateCutOff, words] of [
  ["too", "2 crewmates and the first mate were cut off when Pomade quit."],
  ["alone", "The first mate was cut off when Pomade quit."],
] as const) {
  test.describe(() => {
    test.use({ options: { restarted: true, mateCutOff } });

    test(`the bar counts the first mate that was cut off, ${mateCutOff}, and one press sends all on`, async ({ stage: { screen, page, asked } }, info) => {
      const bar = screen.getByRole("region", { name: "Cut off" });
      await expect(bar).toContainText(words);
      await expect(screen.getByText("cut off when Pomade quit", { exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath("bar.png") });
      await bar.getByRole("button", { name: "Continue all" }).click();
      await expect(bar).toBeHidden();
      expect(asked).toEqual([{ method: "tasks.continueAll", params: { group: "g-pomade" } }]);
    });
  });
}

test("the Group popup sets a project's access and changes GROUP.md, and keeps what was typed", async ({ stage: { screen, asked } }) => {
  await screen.getByRole("button", { name: "Group" }).click();
  const group = popup(screen, /^Group: /);
  await group.getByRole("combobox", { name: "Pm-Planner" }).selectOption("Open for work, in the folder");
  await expect.poll(() => asked).toEqual([{ method: "groups.setAccess", params: { projectId: "planner", access: "open" } }]);
  await expect(group.getByRole("heading", { name: "Agreed for all of them" })).toBeVisible();
  await group.getByRole("button", { name: "Edit" }).click();
  await group.getByRole("textbox", { name: "GROUP.md" }).fill("## Agreed\n\n- Ship on Fridays.");
  await screen.getByRole("button", { name: "Clear" }).click();
  await screen.getByRole("button", { name: "Group" }).click();
  await expect(group.getByRole("textbox", { name: "GROUP.md" })).toHaveValue("## Agreed\n\n- Ship on Fridays.");
  await group.getByRole("button", { name: "Save" }).click();
  await expect(group.getByRole("listitem").filter({ hasText: "Ship on Fridays." })).toBeVisible();
  await expect(group.getByRole("textbox")).toHaveCount(0);
});

test("a message goes to the first mate and joins the exchange", async ({ stage: { screen, asked } }) => {
  await screen.getByRole("textbox", { name: "Message the first mate" }).fill("start on the docs");
  await screen.getByRole("textbox", { name: "Message the first mate" }).press("Enter");
  await expect(screen.getByText("start on the docs")).toBeVisible();
  await expect(screen.getByRole("textbox", { name: "Message the first mate" })).toHaveValue("");
  expect(asked).toEqual([{ method: "mates.send", params: { groupId: "g-pomade", text: "start on the docs" } }]);
});

test.describe(() => {
  test.use({ options: { prompted: true } });

  test("a message that cannot be delivered yet is there and says why", async ({ stage: { screen } }) => {
    await screen.getByRole("textbox", { name: "Message the first mate" }).fill("start on the docs");
    await screen.getByRole("button", { name: "Send" }).click();
    await expect(screen.getByText("start on the docs")).toBeVisible();
    await expect(screen.getByText("Not delivered yet. The first mate waits for you in its terminal.")).toBeVisible();
  });
});

test.describe(() => {
  test.use({ viewport: { width: 940, height: 790 } });

  test("in a window of 1180 px two popups and the list all have their room", async ({ stage: { screen, page } }) => {
    await inList(screen, /How should the roster page/).click();
    await screen.getByRole("button", { name: "Open terminal" }).click();
    await expect(over(page, /^Terminal /)).toBeVisible();
    await expect(waiting(screen)).toBeHidden();
    await listButton(screen).click();
    await expect.poll(async () => (await boxOf(over(page, /^Terminal /))).x).toBeLessThan(400);
    const [left, right, list] = [await boxOf(card(screen, /How should the roster page/)), await boxOf(over(page, /^Terminal /)), await boxOf(waiting(screen))];
    expect(left.x).toBeGreaterThanOrEqual(0);
    expect(left.x + left.width).toBeLessThan(right.x);
    expect(right.x + right.width).toBeLessThan(list.x);
    expect(list.x + list.width).toBe(940);
  });
});

test.describe(() => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("with reduced motion the list goes at once and nothing turns", async ({ stage: { screen } }) => {
    await expect(crewmate(screen, /^Comments on a card/)).toBeVisible();
    expect(await screen.locator("html").evaluate(() => document.getAnimations().filter(({ playState }) => playState === "running").length)).toBe(0);
    await listButton(screen).click();
    await expect(waiting(screen)).toHaveCount(0, { timeout: 100 });
  });
});
