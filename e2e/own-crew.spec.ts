// The Group Leader's screen and the panel's bar over sessions of Crew's own: who waits after a restart, and what a
// crewmate's popup does.

import { expect, test } from "@playwright/test";

import type { EngineCard } from "../src/backend/engine/cardShapes";
import { AT, type FakeEngine, PLAN, SHIPPING, SIGNED_IN } from "../src/backend/engine/engineCards.fixture";
import type { EngineAnswered } from "../src/engine/contract";
import { type OwnCrew, withOwnCrew } from "./support/ownCrew";

const CREW = [
  { id: "s12", key: "SHOP-12", title: "Discount codes", project: "r-shop" },
  { id: "s16", key: "SHOP-16", title: "Empty basket", project: "r-shop" },
  { id: "q14", key: "QUIZ-14", title: "The timer", project: "r-quiz" },
];

function threeAtWork(engine: FakeEngine): void {
  engine.tasks = Object.fromEntries(CREW.map(({ id, ...task }) => [id, { ...task, closed: false, works: true }]));
  engine.board = CREW.map(({ id, key, title, project }, at) => ({ ...SHIPPING, id, key, title, projectId: project, createdAt: SHIPPING.createdAt + at }));
  engine.answers["inf:conversation:last-turn"] = () => ({ you: "Codes first.", reply: { text: "On it." } });
}
const cutOff = (engine: FakeEngine): void => {
  threeAtWork(engine);
  engine.waiting = CREW.map(({ id }) => ({ lane: id, crashed: false }));
};
const heldBy = ({ engine }: OwnCrew) => engine.held.map(([how, lane]) => `${how} ${lane ?? "all"}`);

test("after a restart the crew goes on one by one, or all at once", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      const bar = screen.getByRole("region", { name: "Cut off" });
      await expect(bar).toContainText("Pomade was closed: 3 crewmates wait");
      await bar.getByRole("button", { name: "One by one" }).click();
      await expect(bar.getByRole("listitem")).toHaveCount(3);
      await page.screenshot({ path: info.outputPath("rows.png") });
      await bar.getByRole("button", { name: "Continue Empty basket" }).click();
      await expect(bar).toContainText("Pomade was closed: 2 crewmates wait");
      // The one that went on stays in its place.
      await expect(bar.getByRole("listitem").nth(1)).toContainText("Working");
      await bar.getByRole("button", { name: "Continue all" }).click();
      await expect(bar).toHaveCount(0);
      expect(heldBy(crew)).toEqual(["on s16", "on all"]);
    },
    cutOff,
  );
});

test("Start fresh says when the new conversation begins, and the old one is gone from above the message box", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await expect(screen.getByText("On it.")).toBeVisible();
      await screen.getByRole("button", { name: "Group Leader actions" }).click();
      await screen.getByRole("menuitem", { name: /^Start fresh/ }).click();
      await expect(screen.getByText("Your next message begins a new conversation.")).toBeVisible();
      const isGone = async (): Promise<void> => {
        await expect(screen.getByText("starts with your first message")).toBeVisible();
        await expect(screen.getByText("Codes first.")).toHaveCount(0);
        await expect(screen.getByText("On it.")).toHaveCount(0);
      };
      await isGone();
      await page.screenshot({ path: info.outputPath("fresh.png") });
      await screen.locator("body").evaluate(() => location.reload());
      await expect(screen.getByText("Your next message begins a new conversation.")).toHaveCount(0);
      await isGone();
      await page.screenshot({ path: info.outputPath("fresh-reloaded.png") });
    },
    (engine) => {
      threeAtWork(engine);
      engine.answers["inf:conversation:last-turn"] = () => ({ you: "Codes first.", reply: { text: "On it." }, sentAt: AT });
      const { sessions } = engine.running.engine;
      let present: string | undefined = "own-1";
      const mate = { ...sessions.mate, present: () => present, fresh: () => Promise.resolve(((present = undefined), true)) };
      Object.assign(engine.running.engine, { sessions: { ...sessions, mate } });
    },
  );
});

test("the line over the message box says what came of an answer on a card", async ({ page }, info) => {
  let answered: EngineAnswered | undefined;
  await withOwnCrew(
    page,
    async ({ engine, news, screen: show }) => {
      const screen = await show();
      const lines = screen.getByRole("paragraph").filter({ hasText: /^(you|Group Leader)/ });
      await expect(lines).toHaveText(["youWhat is saved?", "Group LeaderNone saved yet."]);
      await page.screenshot({ path: info.outputPath("before.png") });
      await screen.getByRole("listitem").filter({ hasText: "Save three directions?" }).click();
      await screen.getByRole("button", { name: "Save all three" }).click();
      await expect.poll(() => engine.asked.filter(([request]) => request === "inf:cards:act").length).toBe(1);
      // The turn it began has not ended, so nothing came of it yet.
      await expect(lines).toHaveText(["youWhat is saved?", "Group LeaderNone saved yet."]);
      answered = { at: AT + 1, you: "Save all three", text: "All three are saved." };
      news("inf:event", { type: "firstmate_state", busy: false });
      await expect(lines).toHaveText(["youSave all three", "Group LeaderAll three are saved."]);
      await page.screenshot({ path: info.outputPath("answered.png") });
      await screen.locator("body").evaluate(() => location.reload());
      await expect(lines).toHaveText(["youSave all three", "Group LeaderAll three are saved."]);
      // A message after it stands under it, and takes its place with the reply.
      const later = { you: "And the rest?", sentAt: AT + 2, previous: null };
      engine.answers["inf:conversation:last-turn"] = () => ({ ...later, reply: null });
      news("inf:event", { type: "firstmate_state", busy: true });
      await expect(lines).toHaveText(["Group LeaderAll three are saved.", "youAnd the rest?"]);
      engine.answers["inf:conversation:last-turn"] = () => ({ ...later, reply: { text: "There is no more." } });
      answered = undefined;
      news("inf:event", { type: "firstmate_state", busy: false });
      await expect(lines).toHaveText(["youAnd the rest?", "Group LeaderThere is no more."]);
    },
    (engine) => {
      const { noteDone: _, ...plan } = PLAN as EngineCard & { noteDone?: unknown };
      engine.open = [{ ...plan, title: "Save three directions?", actions: [{ id: "save", label: "Save all three", default: true }, { id: "leave", label: "Leave them" }] } as EngineCard];
      engine.answers["inf:conversation:last-turn"] = () => ({ you: "What is saved?", reply: { text: "None saved yet." }, sentAt: AT, previous: null });
      engine.answers["inf:cards:act"] = () => {
        engine.open = [];
        return { effect: "answered" };
      };
      const { sessions } = engine.running.engine;
      Object.assign(engine.running.engine, { sessions: { ...sessions, mate: { ...sessions.mate, answered: () => answered } } });
    },
  );
});

test("a project's panel sends on that project's crewmates alone", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const bar = crew.panel.getByRole("region", { name: "Cut off" });
      await expect(bar).toContainText("Pomade was closed: 2 crewmates wait");
      const [box, button] = [await bar.boundingBox(), await bar.getByRole("button", { name: "Continue all" }).boundingBox()];
      expect((button?.x ?? 0) + (button?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0) - 12);
      await page.screenshot({ path: info.outputPath("panel.png") });
      await bar.getByRole("button", { name: "Continue all" }).click();
      await expect(bar).toHaveCount(0);
      expect(heldBy(crew).sort()).toEqual(["on s12", "on s16"]);
      expect(crew.engine.waiting.map(({ lane }) => lane)).toEqual(["q14"]);
    },
    cutOff,
  );
});

test("a crewmate is paused, sent on and, once asked, stopped", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await screen.getByRole("button", { name: /^Discount codes/ }).click();
      const popup = screen.getByRole("region", { name: "Task: SHOP-12" });
      await expect(popup.getByRole("button", { name: "Open session" })).toBeVisible();
      // The Agents app tells how full a terminal is, and nothing of a session of Crew's own.
      await expect(popup.getByRole("term").filter({ hasText: /^Context$/ })).toHaveCount(0);
      await expect(popup).not.toContainText("Not known yet");
      await page.screenshot({ path: info.outputPath("task.png") });
      await popup.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(popup).toContainText("Paused by you");
      // Chromium drops a mouse press in the frame where a button turns on again.
      await popup.getByRole("button", { name: "Continue", exact: true }).press("Enter");
      await expect(popup).toContainText("Working");
      await popup.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(popup).toContainText("Stop SHOP-12 now? Its session ends at once. The task and its files stay.");
      expect(heldBy(crew)).toEqual(["paused s12", "on s12"]);
      await popup.getByRole("button", { name: "Stop now" }).click();
      await expect(popup).toContainText("Stopped by you");
      expect(heldBy(crew)).toEqual(["paused s12", "on s12", "stopped s12"]);
      await popup.getByRole("button", { name: "Open session" }).click();
      await expect.poll(() => crew.fake.screenPopups("g-shop").beside).toMatchObject([{ kind: "view", key: "session:g-shop:s12" }]);
    },
    threeAtWork,
  );
});

test("a crewmate that waits after a restart is stopped, or paused, before it goes on by itself", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await screen.getByRole("button", { name: /^Discount codes/ }).click();
      const codes = screen.getByRole("region", { name: "Task: SHOP-12" });
      await expect(codes).toContainText("Its session is closed");
      await codes.getByRole("button", { name: "Stop", exact: true }).click();
      await codes.getByRole("button", { name: "Stop now" }).click();
      await expect(codes).toContainText("Stopped by you");
      await expect(codes.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
      await page.keyboard.press("Escape");
      await screen.getByRole("button", { name: /^Empty basket/ }).click();
      const basket = screen.getByRole("region", { name: "Task: SHOP-16" });
      await basket.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(basket).toContainText("Paused by you");
      expect(heldBy(crew)).toEqual(["stopped s12", "paused s16"]);
      // A paused one can still be stopped.
      await basket.getByRole("button", { name: "Stop", exact: true }).click();
      await basket.getByRole("button", { name: "Stop now" }).click();
      await expect(basket).toContainText("Stopped by you");
    },
    (engine) => {
      threeAtWork(engine);
      engine.board = engine.board.map((task) => ({ ...task, activity: "interrupted" }));
    },
  );
});

test("one of those Pomade's end cut off is stopped, and Continue all leaves it", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await screen.getByRole("button", { name: /^Discount codes/ }).click();
      const codes = screen.getByRole("region", { name: "Task: SHOP-12" });
      await codes.getByRole("button", { name: "Stop", exact: true }).click();
      await codes.getByRole("button", { name: "Stop now" }).click();
      await expect(codes).toContainText("Stopped by you");
      await page.keyboard.press("Escape");
      await expect(screen.getByRole("region", { name: "Cut off" })).toContainText("2 crewmates wait");
      expect(heldBy(crew)).toEqual(["stopped s12"]);
    },
    cutOff,
  );
});

test("Sign in opens the settings and leaves the card up, which says that it is over once the crew is signed in", async ({ page }) => {
  await withOwnCrew(
    page,
    async ({ fake, engine, accountChanged, screen: open }) => {
      const screen = await open();
      await screen.getByRole("button", { name: /Claude is signed out/ }).click();
      await screen.getByRole("button", { name: "Sign in" }).click();
      await expect.poll(() => fake.openedTabs.filter((opened) => JSON.stringify(opened).includes('"settings"')).length).toBe(1);
      await expect(screen.getByRole("heading", { name: "Claude is signed out" })).toHaveCount(1);
      engine.account = SIGNED_IN;
      accountChanged();
      await expect(screen.getByRole("heading", { name: "This card is over" })).toBeVisible();
    },
    (engine) => {
      threeAtWork(engine);
      engine.account = { ...SIGNED_IN, login: { status: "signed-out" } };
    },
  );
});

test("every time follows the hours of the Mac, at once when they change", async ({ page }, info) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await screen.getByRole("button", { name: /^Discount codes/ }).click();
      const started = screen.getByRole("region", { name: "Task: SHOP-12" }).getByText(/^Started /);
      await expect(started).toHaveText(/^Started today \d{1,2}:\d\d\s[AP]M$/);
      await page.screenshot({ path: info.outputPath("hours-12.png") });
      await crew.showsHours("h23");
      await expect(started).toHaveText(/^Started today \d\d:\d\d$/);
      await page.screenshot({ path: info.outputPath("hours-24.png") });
    },
    (engine) => {
      threeAtWork(engine);
      const now = Date.now();
      engine.board = engine.board.map((task) => ({ ...task, createdAt: now, startedAt: now }));
    },
  );
});

test("the gear of the Group Leader's screen opens Crew's settings in the Workspace project, in own sessions too", async ({ page }) => {
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await screen.getByRole("button", { name: "Crew settings" }).click();
      await expect.poll(() => crew.fake.appTabs).toMatchObject([{ route: "settings", projectId: "__workspace__" }]);
      await expect(crew.tab.getByRole("heading", { name: "Crew settings" })).toBeVisible();
    },
    threeAtWork,
  );
});
