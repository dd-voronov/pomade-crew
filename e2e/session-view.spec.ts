// A crewmate's session in a popup of the Group Leader's screen and in a tab of the project: read from its end up, followed
// while it goes on, written to, stopped, and read only once its task is closed.

import { expect, type Locator, test as base } from "@playwright/test";
import { connect } from "pomade-kit/sdk";

import { ownToolLine } from "../engine/src/core/tasks/ownToolLines";
import { type MateStage, withMateStage } from "./support/mateStage";
import { openOver } from "./support/popupLayer";
import { resize } from "./support/resize";
import { atWork, KEY, line, PICTURE, ran, said, type SessionStand, sessionStand, VIEW } from "./support/session";

type Open = { stage: MateStage; session: SessionStand; view: Locator; log: Locator; box: Locator; /** Crew tells of a change. */ told: () => Promise<void> };
const test = base.extend<{ session: SessionStand; open: Open }>({
  session: async ({}, use) => use(sessionStand(atWork())),
  open: async ({ page, session }, use) =>
    withMateStage(page, { api: { ...session.api, "mates.past": () => Promise.resolve({ conversations: [{ path: "", session: "c-1", startedAt: 1, endedAt: 2, about: "Plan the week" }] }) } }, async (stage) => {
      openOver(stage.fake, "g-pomade", { main: VIEW });
      const view = stage.screen.getByRole("region", { name: "Session", exact: true });
      await use({ stage, session, view, log: view.getByRole("log"), box: view.getByRole("textbox"), told: () => stage.publish("session.changed", KEY) });
    }),
});

const fromEnd = (log: Locator): Promise<number> => log.evaluate((box) => Math.round(box.scrollHeight - box.scrollTop - box.clientHeight));
const topOf = async (row: Locator): Promise<number> => Math.round((await row.boundingBox())?.y ?? NaN);

test("the lines read as they were said and done; a fold opens under its line, which stays where it is", async ({ open, session }, info) => {
  const { log, box, view } = open;
  session.answer = { live: "The browser tests take about a minute. While they run, I write", cards: [{ id: "card-t1-place", title: "Which place should the toggle have?", ending: "answered" }], change: { label: "#12", url: "https://example.com/12", checks: { state: "running", words: "checks running" } } };
  session.lines.push(line({ kind: "sent", from: "owner", text: "Move the toggle to the top", waits: "queued" }));
  await open.told();
  await expect(log).toContainText("While they run, I write");
  await expect(log).toContainText("Move the toggle to the topqueued");
  await expect(log).toContainText("Card · answered");
  await expect(log).toContainText("Plan · 1 of 3");
  await expect(log).toContainText("running…");
  await expect(view).toContainText(/Working…4m \d\ds·⌃C to interrupt·Stop/);
  await expect(box).toBeFocused();
  expect(await fromEnd(log)).toBeLessThanOrEqual(1);
  await open.stage.page.screenshot({ path: info.outputPath("at-work.png") });

  const edit = log.locator('[data-kind="tool"]').filter({ hasText: "settings.css" }).last();
  const before = await topOf(edit);
  await edit.getByRole("button", { name: "open" }).click();
  await expect(edit).toContainText("+ " + "  margin-bottom: 16px;");
  expect(await topOf(edit)).toBe(before);
  const failed = log.locator('[data-kind="tool"]').filter({ hasText: "FAIL src/settings" });
  await failed.getByRole("button", { name: "+1 line" }).click();
  await expect(failed).toContainText("expected 16 to be 8");
  await open.stage.page.screenshot({ path: info.outputPath("open.png") });
  await edit.getByRole("button", { name: "fold" }).click();
  await expect(edit).not.toContainText("margin-bottom");
});

test("2,000 lines draw only those in sight, and new ones wait for a reader who went up", async ({ open, session }, info) => {
  const { log, view, told } = open;
  session.lines = Array.from({ length: 2000 }, (_, at) => (at % 2 ? ran("Read", `src/file-${at}.ts`, "one\ntwo") : said(`Step ${at}, ${"some words ".repeat(at % 17)}`)));
  await told();
  await expect(log).toContainText("src/file-1999.ts");
  expect(await fromEnd(log)).toBeLessThanOrEqual(1);
  expect(await log.locator("[data-line]").count()).toBeLessThan(150);

  await log.hover();
  await open.stage.page.mouse.wheel(0, -4000);
  await expect(log).not.toContainText("src/file-1999.ts");
  const seen = log.locator("[data-line]").filter({ hasText: /^.*src\/file-/ });
  const first = await seen.nth(Math.floor((await seen.count()) / 2)).getAttribute("data-line");
  const row = log.locator(`[data-line="${first}"]`);
  const before = await topOf(row);
  session.lines = [...session.lines, said("One more step.")];
  await told();
  await expect(view.getByRole("button", { name: "New lines" })).toBeVisible();
  expect(await topOf(row)).toBe(before);
  await open.stage.page.screenshot({ path: info.outputPath("new-lines.png") });
  await view.getByRole("button", { name: "New lines" }).click();
  await expect(log).toContainText("One more step.");
  expect(await fromEnd(log)).toBeLessThanOrEqual(1);
  await expect(view.getByRole("button", { name: "New lines" })).toBeHidden();

  // What it is writing grows below the place too.
  session.answer = { ...session.answer, live: "Now the last" };
  await told();
  await expect(log).toContainText("Now the last");
  await log.hover();
  await open.stage.page.mouse.wheel(0, -4000);
  await expect(log).not.toContainText("One more step.");
  await expect(view.getByRole("button", { name: "New lines" })).toBeHidden();
  session.answer = { ...session.answer, live: "Now the last step" };
  await told();
  await expect(view.getByRole("button", { name: "New lines" })).toBeVisible();
});

test("earlier lines come above the one that is read, which stays", async ({ open, session }) => {
  const { log, told } = open;
  session.lines = Array.from({ length: 300 }, (_, at) => said(`Step ${at}. ${"Words that take a second row. ".repeat(at % 9)}`));
  session.oldest = 1140;
  session.part = 100;
  await told();
  await expect(log).toContainText("Step 299.");
  await log.press("Home");
  await expect(log).toContainText("1,340 earlier lines · Show earlier");
  const row = log.locator("[data-line]").filter({ hasText: "Step 200." });
  const before = await topOf(row);
  await log.getByRole("button", { name: "Show earlier" }).click();
  await expect(log).toContainText("Step 199.");
  await expect.poll(async () => Math.abs((await topOf(row)) - before)).toBeLessThanOrEqual(1);
  await log.press("Home");
  await log.getByRole("button", { name: "Show earlier" }).click();
  await log.press("Home");
  await expect(log).toContainText("1,140 earlier lines");
  await expect(log.getByRole("button", { name: "Show earlier" })).toBeHidden();
});

test("words stream in, and the view follows them", async ({ open, session }) => {
  const { log, told } = open;
  await expect(log).toContainText("pnpm test:e2e settings");
  let words = "";
  for (const word of "I write the text of the pull request now, with every change and why it was made, one after the other".split(" ")) {
    words += `${word} `;
    session.answer = { live: words };
    await told();
  }
  await expect(log).toContainText("one after the other");
  expect(await fromEnd(log)).toBeLessThanOrEqual(1);
  // Once the session holds them they stand there one time.
  session.lines = [...session.lines, said(words.trim())];
  await told();
  await expect(log.getByText("one after the other")).toHaveCount(1);
});

test("a line goes to the crewmate; one that is refused stays in the box, with the reason", async ({ open, session }, info) => {
  const { box, view, log } = open;
  await expect(box).toBeFocused();
  session.refusal = "This task's crewmate has not started yet.";
  await box.fill("Move the toggle to the top");
  await box.press("Enter");
  await expect(view.getByRole("alert")).toHaveText("This task's crewmate has not started yet.");
  await expect(box).toHaveValue("Move the toggle to the top");
  await open.stage.page.screenshot({ path: info.outputPath("refused.png") });
  delete session.refusal;
  await box.press("Shift+Enter");
  await box.pressSequentially("and keep it there");
  await expect(view.getByRole("alert")).toBeHidden();
  await box.press("Enter");
  await expect(log).toContainText("Move the toggle to the top\nand keep it therequeued");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  expect(session.asked.filter(({ method }) => method === "sessions.send").at(-1)?.params).toMatchObject({ ...KEY, text: "Move the toggle to the top\nand keep it there" });
  await box.fill("x".repeat(4001));
  await expect(view).toContainText("Too long to send. Shorten it.4,001 / 4,000");
  await box.press("Enter");
  expect(session.asked.filter(({ method }) => method === "sessions.send")).toHaveLength(2);
});

// The Owner's ask: a status line in every session, above all how full the context is, and who started the agent.
test("the line under the box says how full the context is, the model, the cost and who started it; what has no room goes from its end", async ({ open, session, page }, info) => {
  const { view, box } = open;
  const status = view.getByRole("group", { name: "Status" });
  const parts = status.locator(":scope > span");
  const shown = async (): Promise<string[]> => {
    const row = await status.boundingBox();
    const boxes = await Promise.all((await parts.all()).map(async (part) => ({ text: (await part.textContent()) ?? "", box: await part.boundingBox() })));
    return boxes.filter(({ box: at }) => at && row && at.y < row.y + row.height).map(({ text }) => text);
  };
  await expect(parts).toHaveText(["54% · 174k", "Opus 5.6, medium", "$14.10", "started by Group Leader"]);
  expect(await shown()).toHaveLength(4);
  const colour = () => status.locator("i").evaluate((bar) => getComputedStyle(bar).backgroundColor);
  const colours = [await colour()];
  await page.screenshot({ path: info.outputPath("status.png") });
  for (const total of [225_400, 273_700]) {
    session.answer = { agent: { context: { total, max: 322_000 }, model: null, effort: null, costUsd: null, started: { is: "lead", task: { id: "t-0", key: "CREW-7", title: "Themes" } } } };
    await open.told();
    await expect(parts).toHaveText([total === 225_400 ? "70% · 225k" : "85% · 274k", "started by CREW-7"]);
    colours.push(await colour());
  }
  expect(new Set(colours).size).toBe(3);
  await page.screenshot({ path: info.outputPath("status-full.png") });

  session.answer = {};
  await open.told();
  await expect(parts).toHaveCount(4);
  await resize(page, open.stage.fake, { width: 690, height: 800 });
  await expect.poll(async () => (await shown()).length).toBeLessThan(4);
  expect((await shown())[0]).toBe("54% · 174k");
  await resize(page, open.stage.fake, { width: 658, height: 800 });
  await expect.poll(shown).toEqual(["54% · 174k"]);
  await page.screenshot({ path: info.outputPath("status-narrow.png") });

  session.refusal = "This task is closed.";
  await box.fill("Go on");
  await box.press("Enter");
  await expect(view.getByRole("alert")).toHaveText("This task is closed.");
  await expect(status).toHaveCount(0);
});

test("⌃C ends its turn, and so does Stop", async ({ open, session }, info) => {
  const { box, view, log } = open;
  await box.press("Control+c");
  await expect(log).toContainText("You stopped its turn.");
  await expect(view).toContainText("Idle");
  await expect(view.getByRole("button", { name: "Stop" })).toBeHidden();
  await open.stage.page.screenshot({ path: info.outputPath("stopped.png") });
  await box.press("Control+c");
  session.answer = {};
  await open.told();
  await view.getByRole("button", { name: "Stop" }).click();
  await expect(view).toContainText("Idle");
  expect(session.asked.filter(({ method }) => method === "sessions.interrupt")).toHaveLength(2);
});

test("where a queued line starts the next turn at once, that turn can be stopped too", async ({ open, session }) => {
  const { box, log, view } = open;
  session.goesOn = true;
  await box.press("Control+c");
  await expect(log).toContainText("You stopped its turn.");
  await expect(view).toContainText("Working…");
  await expect(view.getByRole("button", { name: "Stop", exact: true })).toBeEnabled();
});

test("files and pictures go with the words; what cannot go is refused at once", async ({ open, session }, info) => {
  const { box, view } = open;
  const pick = view.locator('input[type="file"]');
  await pick.setInputFiles([{ name: "shelf.png", mimeType: "image/png", buffer: Buffer.from(PICTURE, "base64") }, { name: "prices.csv", mimeType: "text/csv", buffer: Buffer.alloc(4 * 1024 * 1024, "a") }, { name: "empty.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) }]);
  await expect(view.getByRole("alert")).toHaveText("empty.txt is empty, or it is a folder.");
  await expect(view.getByRole("button", { name: "Take away shelf.png" })).toBeVisible();
  await open.stage.page.screenshot({ path: info.outputPath("files.png") });
  await pick.setInputFiles({ name: "film.mov", mimeType: "video/quicktime", buffer: Buffer.alloc(26 * 1024 * 1024) });
  await expect(view.getByRole("alert")).toHaveText("film.mov is larger than 25 MB.");
  await box.press("Enter");
  await expect(view.getByRole("button", { name: /^Take away/ })).toHaveCount(0);
  const parts = session.asked.filter(({ method }) => method === "sessions.file");
  expect(parts.map(({ params }) => params.at)).toEqual([0, 0, 3 * 1024 * 1024]);
  expect(session.asked.filter(({ method }) => method === "sessions.send").at(-1)?.params).toMatchObject({ text: "", files: [{ name: "shelf.png" }, { name: "prices.csv" }] });
});

test("a picture it saw is shown, and larger when pressed", async ({ open, session }, info) => {
  session.lines = [ran("Read", "shot.png", "", "", { pictures: [{ ref: "p-1" }] })];
  await open.told();
  const shot = open.log.getByRole("button", { name: "A picture it saw. Show larger" });
  await expect(shot).toBeVisible();
  await shot.click();
  await expect(open.log.getByRole("button", { name: "A picture it saw. Show smaller" })).toBeVisible();
  await open.stage.page.screenshot({ path: info.outputPath("picture.png") });
});

test("a closed session is read, and not written to; and stays when its file is not read again", async ({ open, session }, info) => {
  const { view, box, log } = open;
  session.answer = { standing: "closed", since: null };
  await open.told();
  await expect(view).toContainText("This task is closed; its session reads as it ran.");
  await expect(box).toHaveCount(0);
  await expect(view.getByRole("group", { name: "Status" })).toContainText("54% · 174k");
  await expect(log).toContainText("Which place should the toggle have?");
  await open.stage.page.screenshot({ path: info.outputPath("closed.png") });
  session.answer = { ...session.answer, lines: "unread" };
  const asked = session.asked.length;
  await open.told();
  await expect.poll(() => session.asked.length).toBeGreaterThan(asked);
  await expect(log).toContainText("Which place should the toggle have?");
});

test("a turn that failed says so, and a held crewmate is paused", async ({ open, session }, info) => {
  session.answer = { standing: "paused", since: null };
  session.lines = [...session.lines, line({ kind: "report", summary: "The toggle is in.", text: "The toggle is in.\n\nThe tests pass." }), line({ kind: "compacted" }), line({ kind: "failed", text: "The service is overloaded. Try again in a moment." })];
  await open.told();
  await expect(open.log).toContainText("The service is overloaded. Try again in a moment.");
  await expect(open.view).toContainText("Paused · you hold its browser");
  await expect(open.view.getByRole("button", { name: "Stop" })).toBeHidden();
  await open.stage.page.screenshot({ path: info.outputPath("failed-paused.png") });
});

test("a session without lines says why", async ({ open, session, page }, info) => {
  const { stage, log } = open;
  const other = (lane: string) => openOver(stage.fake, "g-pomade", { main: { ...VIEW, key: `session:g-pomade:${lane}` } });
  session.lines = [];
  other("t-2");
  await expect(log).toHaveText("No session lines to show yet.");
  await page.screenshot({ path: info.outputPath("nothing-yet.png") });
  session.answer = { lines: "unread" };
  other("t-3");
  await expect(log).toHaveText("This crewmate’s session could not be read.");
  session.missing = true;
  other("t-4");
  await expect(log).toHaveText("This session is not here any more.");
  await expect(open.box).toHaveCount(0);
});

test("⌘F finds words in lines that are out of sight, from the last one up", async ({ open, session }, info) => {
  const { view, log, box, told } = open;
  session.lines = Array.from({ length: 600 }, (_, at) => said(at % 200 === 7 ? `Step ${at}, the needle.` : `Step ${at}.`));
  await told();
  await expect(log).toContainText("Step 599.");
  await box.press("Meta+f");
  const field = view.getByRole("textbox", { name: "Find in this session" });
  await expect(field).toBeFocused();
  await field.fill("NEEDLE");
  await expect(view.getByRole("search")).toContainText("3 of 3");
  await expect(log.getByText("Step 407, the needle.")).toBeInViewport();
  await field.press("Enter");
  await expect(view.getByRole("search")).toContainText("2 of 3");
  await expect(log.getByText("Step 207, the needle.")).toBeInViewport();
  await open.stage.page.screenshot({ path: info.outputPath("find.png") });
  await field.press("Escape");
  await expect(view.getByRole("search")).toBeHidden();
  await expect(box).toBeFocused();
  await expect(log.getByText("Step 207, the needle.")).toBeInViewport();
  expect(await log.locator("[data-line]").count()).toBeLessThan(150);
});

test("at 320 px it has room", async ({ open, page }, info) => {
  const { stage } = open;
  const app = await connect({ transport: stage.fake.createTransport({ surface: "tab" }) });
  // eslint-disable-next-line playwright/no-conditional-in-test -- narrows the type; a refused connection is a broken harness
  if (app.status !== "connected") throw new Error(app.status);
  await stage.place.leave();
  await app.host.tabs.openApp(VIEW.page.tab);
  await page.setViewportSize({ width: 604, height: 700 });
  const tab = page.locator('iframe[data-surface="tab"]:not([data-screen]):visible').contentFrame();
  await expect(tab.getByRole("log")).toContainText("pnpm test:e2e settings");
  await expect(tab.getByRole("textbox")).toHaveAttribute("placeholder", "Message to the crewmate");
  expect(await tab.getByRole("log").evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath("narrow.png") });
  app.host.close();
});

test("a past conversation of the Group Leader opens beside the list, read only", async ({ open, session }, info) => {
  const { stage } = open;
  session.answer = { standing: "closed", since: null, title: "", project: null };
  openOver(stage.fake, "g-pomade", { main: { kind: "card", key: "conversations" } });
  await stage.screen.getByRole("button", { name: /^Plan the week/ }).click();
  await expect(stage.page.getByRole("region", { name: "Session Pomade · Group Leader" })).toBeVisible();
  await expect(open.view).toContainText("This conversation has ended; it reads as it ran.");
  expect(session.asked.at(-1)?.params).toMatchObject({ groupId: "g-pomade", lane: "firstmate", past: "c-1" });
  await stage.page.screenshot({ path: info.outputPath("first-mate.png") });
});

test.describe("a Group Leader at work", () => {
  const MATE = { ...KEY, lane: "firstmate" };
  const VIEW_OF_MATE = { ...VIEW, key: "session:g-pomade:firstmate", title: "Pomade · Group Leader", page: { tab: { ...VIEW.page.tab, key: "session:g-pomade:firstmate", title: "Group Leader", route: "session/g-pomade%2Ffirstmate" } } };
  const queued = (text: string) => line({ kind: "sent", from: "owner", text, waits: "queued", cancel: `ask-${text}` });
  test.use({ session: async ({}, use) => use(Object.assign(sessionStand([line({ kind: "sent", from: "owner", text: "Look at the build logs" }), said("I look at them now."), queued("Delete the old ones"), queued("Then tell me how large they were, and which of the projects wrote the most of them this week")], { title: "", project: null }), { cancels: true })) });

  test("what the Owner sent waits in its order, and is cancelled where it stands", async ({ open, session }, info) => {
    const { stage, log, box } = open;
    openOver(stage.fake, "g-pomade", { main: VIEW_OF_MATE });
    await expect(log).toContainText("Delete the old onesqueued · Cancel");
    await stage.page.screenshot({ path: info.outputPath("queued.png") });
    await box.fill("And one more");
    await box.press("Enter");
    await expect(log.locator('[data-kind="sent"]')).toContainText(["Look at the build logs", "Delete the old ones", "Then tell me", "And one more"]);
    await expect(box).toHaveValue("");

    const row = log.locator('[data-kind="sent"]').filter({ hasText: "Delete the old ones" });
    await row.getByRole("button", { name: "Cancel" }).click();
    await expect(row).toHaveCount(0);
    await expect(box).toHaveValue("Delete the old ones");
    await expect(box).toBeFocused();
    expect(session.asked.filter(({ method }) => method === "sessions.cancel").at(-1)?.params).toEqual({ ...MATE, id: "ask-Delete the old ones" });

    // The box holds words now, and keeps them.
    await log.locator('[data-kind="sent"]').filter({ hasText: "And one more" }).getByRole("button", { name: "Cancel" }).click();
    await expect(log).not.toContainText("And one more");
    await expect(box).toHaveValue("Delete the old ones");
    await stage.page.setViewportSize({ width: 374, height: 820 });
    await expect(log).toContainText("this weekqueued · Cancel");
    await stage.page.screenshot({ path: info.outputPath("queued-374.png") });
  });

  test("a message heard in that moment stays, and the screen says so", async ({ open, session }, info) => {
    const { stage, view, log, box } = open;
    openOver(stage.fake, "g-pomade", { main: VIEW_OF_MATE });
    session.hears = true;
    const row = log.locator('[data-kind="sent"]').filter({ hasText: "Delete the old ones" });
    await row.getByRole("button", { name: "Cancel" }).click();
    await expect(view.getByRole("alert")).toHaveText("The Group Leader has heard this message already.");
    await expect(row).toHaveText(">Delete the old ones");
    await expect(box).toHaveValue("");
    await stage.page.screenshot({ path: info.outputPath("heard.png") });
  });
});

test("a copy of its tab follows the session's name, and gives it back when a card takes its place", async ({ open: { stage } }) => {
  const { fake, page, place } = stage;
  await place.leave();
  const titles = () => fake.appTabs.filter(({ projectId }) => projectId === "crew").map(({ title }) => title);
  fake.openAppTab({ projectId: "crew", route: VIEW.page.tab.route });
  const tab = page.locator("iframe[data-surface=\"tab\"]:not([data-screen]):visible").contentFrame();
  await expect(tab.getByRole("log")).toContainText("pnpm test:e2e settings");
  await expect.poll(titles).toEqual(["Theme toggle"]);
  fake.openAppTab({ projectId: "crew", route: "card/card-agnt-31-limits" });
  await expect.poll(titles).toEqual(["Crew"]);
});

test("the card it waits at comes in front, with the session beside it", async ({ open, session }, info) => {
  const { stage, view } = open;
  const card = "card-agnt-31-limits";
  session.answer = { standing: "waiting", since: null, waitingCard: card, cards: [{ id: card, title: "Which place should the toggle have?" }] };
  await open.told();
  await expect(view).toContainText("Waiting on you");
  await open.stage.page.screenshot({ path: info.outputPath("waiting.png") });
  await open.box.fill("Half a thought");
  await view.getByText("Waiting on you·Show the card").getByRole("button", { name: "Show the card" }).click();
  await expect(stage.page.getByRole("region", { name: "Session Pm-Crew · Theme toggle" })).toBeVisible();
  // Its words are there still.
  await expect(open.box).toHaveValue("Half a thought");
  await expect(stage.screen.getByRole("complementary", { name: "Waiting on you" })).toBeHidden();
  await expect(stage.screen.getByRole("region", { name: /^(Decision|Card)/ }).or(stage.screen.getByRole("heading", { name: /roster page/ })).first()).toBeVisible();
  await stage.page.screenshot({ path: info.outputPath("card-and-session.png") });
});

test("the tab of the project shows the same session, its state and its name; a Claude session's id leads to that one tab", async ({ open, session }, info) => {
  const { stage } = open;
  const { fake, page, place } = stage;
  const ours = () => fake.appTabs.filter(({ key }) => key?.startsWith("session"));
  const app = await connect({ transport: fake.createTransport({ surface: "tab" }) });
  // eslint-disable-next-line playwright/no-conditional-in-test -- narrows the type; a refused connection is a broken harness
  if (app.status !== "connected") throw new Error(app.status);
  /** What Pomade opens for a session of which it knows the Claude id. */
  const clicked = (id: string) => app.host.tabs.openApp({ key: `session-of:${id}`, kind: "session", route: `session-of/${id}`, projectId: "crew" });
  await place.leave();
  session.found = { status: "starting" };
  await clicked("s-early");
  const tab = page.locator("iframe[data-surface=\"tab\"]:not([data-screen]):visible").contentFrame();
  await expect(tab.getByRole("heading")).toHaveText("Crew is starting. The session opens in a moment.");
  session.found = { status: "ok", key: KEY, title: "Theme toggle", project: { id: "crew", name: "Pm-Crew" } };
  await expect.poll(() => ours().map(({ key, title }) => [key, title])).toEqual([["session:g-pomade:t-1", "Theme toggle"]]);
  await expect(tab.getByRole("log")).toContainText("pnpm test:e2e settings");
  await expect.poll(() => ours()[0]?.state).toBe("working");
  await page.screenshot({ path: info.outputPath("tab.png") });

  await clicked("s-later");
  await expect.poll(() => ours().map(({ key }) => key)).toEqual(["session:g-pomade:t-1"]);

  session.found = { status: "missing" };
  await clicked("s-else");
  await expect(tab.getByRole("heading")).toHaveText("Crew has no record of this session.");
  await page.screenshot({ path: info.outputPath("no-record.png") });
  app.host.close();
});

test("a call of the crew's own tools reads in plain words, wide and narrow", async ({ open, session, page }, info) => {
  const calls = [["tasks", "", {}], ["spawn_crewmate", "", {}], ["steer_crewmate", "", {}], ["crew_status", "", {}], ["read_project_file", "src/settings/SettingsPage.tsx", {}], ["settle_task", "", { mode: "discard" }], ["show_merge_card", "", {}]] as const;
  session.lines = calls.map(([name, target, args]) => ran(name, target, "", ownToolLine(name, args) ?? ""));
  await open.told();
  for (const words of ["Started a crewmate", "Sent a crewmate a message", "Discarded a task's work", "Read a project's file"]) await expect(open.log).toContainText(words);
  await expect(open.log).not.toContainText("Used ");
  await page.screenshot({ path: info.outputPath("tools-wide.png") });
  const { stage } = open;
  const app = await connect({ transport: stage.fake.createTransport({ surface: "tab" }) });
  // eslint-disable-next-line playwright/no-conditional-in-test -- narrows the type; a refused connection is a broken harness
  if (app.status !== "connected") throw new Error(app.status);
  await stage.place.leave();
  await app.host.tabs.openApp(VIEW.page.tab);
  await page.setViewportSize({ width: 284 + 374, height: 700 });
  const log = page.locator('iframe[data-surface="tab"]:not([data-screen]):visible').contentFrame().getByRole("log");
  await expect(log).toContainText("Started a crewmate");
  expect(await log.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath("tools-narrow.png") });
  app.host.close();
});

test("two times of one past conversation keep to one line beside its first words", async ({ page }, info) => {
  const [from, to] = [new Date(2026, 11, 24, 10, 56).getTime(), new Date(2026, 11, 24, 12, 48).getTime()];
  const about = "Plan the week, and look which of the crewmates still wait for a word about the settings page";
  await page.clock.setFixedTime(to + 60_000);
  await withMateStage(page, { api: { "mates.past": () => Promise.resolve({ conversations: [{ path: "", session: "c-1", startedAt: from, endedAt: to, about }] }) } }, async (stage) => {
    openOver(stage.fake, "g-pomade", { main: { kind: "card", key: "conversations" } });
    const times = stage.screen.getByText("10:56\u00a0AM – 12:48\u00a0PM");
    await expect(times).toBeVisible();
    expect((await times.boundingBox())?.height).toBeLessThan(24);
    await page.screenshot({ path: info.outputPath("past-times.png") });
  });
});
