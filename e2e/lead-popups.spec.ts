// What a team lead brings to the popups of the Group Leader's screen: what merges without the Owner, the card that asks
// for a test, and the lead's own popup with its crew.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, type FrameLocator, type Locator, type Page, test, type TestInfo } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";

import { AT, type FakeEngine, FEE, SHIPPING } from "../src/backend/engine/engineCards.fixture";
import type { EngineCard } from "../src/backend/engine/cardShapes";
import type { EngineCrewFacts } from "../src/engine/contract";
import { popupOf } from "../src/ui/mate/popups";
import { GROUP, withOwnCrew } from "./support/ownCrew";
import { aMoment } from "./support/pace";
import { openOver } from "./support/popupLayer";
import { resize } from "./support/resize";

const WIDE = { width: 1288, height: 860 };
const NARROW = { width: 700, height: 860 };

const asked = (engine: FakeEngine, name: string): unknown[][] => engine.asked.filter(([request]) => request === name);

/** The whole screen in both themes, wide and narrow, as the prototype's pictures are. */
async function shots(page: Page, fake: FakeHost, screen: FrameLocator, info: TestInfo, name: string): Promise<void> {
  for (const [size, as] of [[WIDE, "wide"], [NARROW, "narrow"]] as const)
    for (const theme of ["dark", "light"] as const) {
      fake.setTheme(theme);
      await expect(screen.locator("html")).toHaveAttribute("data-theme", theme);
      await page.mouse.move(2, 2);
      await resize(page, fake, size);
      const popup = screen.locator("[data-popup]");
      const over = await popup.evaluate((box) => Math.max(...[...box.querySelectorAll("*")].map((each) => each.getBoundingClientRect().right)) - box.getBoundingClientRect().right);
      expect(over, `${name}, ${as}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`${name}-${as}-${theme}.png`) });
    }
  await resize(page, fake, WIDE);
}

test("a group's choice of what merges without the Owner is made in its popup, and a file nobody chose says so", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, workspace, screen: open }) => {
      const screen = await open();
      const settings = join(workspace, "Apps/pomade-crew/groups", GROUP, "settings.json");
      const saved = (): unknown => (existsSync(settings) ? (JSON.parse(readFileSync(settings, "utf8")) as { mergeAlone?: string }).mergeAlone : undefined);
      const opened = async () => {
        await screen.getByRole("button", { name: "Group", exact: true }).click();
        return screen.getByRole("region", { name: /^Group:/ }).getByRole("radiogroup", { name: "What merges without you" });
      };
      let choice = await opened();
      const popup = screen.getByRole("region", { name: /^Group:/ });
      await expect(choice.getByRole("radio", { name: /^Nothing/ })).toBeChecked();
      await expect(popup).toContainText("A crewmate of a team lead merges into its lead’s branch; its lead decides that.");
      await shots(page, fake, screen, info, "group");

      await choice.getByRole("radio", { name: /^Low-risk only/ }).check();
      await expect.poll(saved).toBe("low");
      await expect(popup).toContainText("You are told of each such merge afterwards.");
      await choice.getByRole("radio", { name: /^Low-risk only/ }).press("ArrowDown");
      await expect.poll(saved).toBe("everything");
      await screen.getByRole("button", { name: "Close", exact: true }).click();
      choice = await opened();
      await expect(choice.getByRole("radio", { name: /^Everything/ })).toBeChecked();
      await expect(popup.getByRole("alert")).toHaveCount(0);

      // Another hand than the Owner's wrote the file.
      writeFileSync(settings, '{ "mergeAlone": "low" }');
      await screen.getByRole("button", { name: "Close", exact: true }).click();
      choice = await opened();
      await expect(choice.getByRole("radio", { name: /^Nothing/ })).toBeChecked();
      await expect(popup.getByRole("alert")).toContainText("was not chosen in Crew on this Mac");
      await shots(page, fake, screen, info, "group-problem");

      writeFileSync(settings, "{ half a file");
      await choice.getByRole("radio", { name: /^Everything/ }).check();
      await expect(popup.getByRole("alert")).toContainText("Nothing was changed: ");
      await expect(choice.getByRole("radio", { name: /^Nothing/ })).toBeChecked();
      expect(readFileSync(settings, "utf8")).toBe("{ half a file");
    },
    () => undefined,
  );
});

const TEST_CARD = {
  ...FEE,
  id: "card-9f2c1a7b-tested",
  title: "Try it: pay with one press",
  pictures: undefined,
  body: "<p>It is in <code>main</code> since 2:05 PM. Two things to try:</p><ol><li>Buy something as <b>Test buyer 1</b>: one press on “Pay now” is enough.</li><li>Pay with the card that has run out. It says so, and nothing is ordered.</li></ol><h3>After your press</h3><p>I close the ticket, bring the docs and the backlog up to date, and end. If something is wrong, write it below: I stay, mend it and ask you again.</p>",
  actions: [{ id: "tested", label: "I have tested it, it is done", default: true, effect: { kind: "host", op: "owner-tested", arg: "9f2c1a7b" } }],
  asked: { at: AT - 60_000, text: "People who bought before should pay with one press." },
} as unknown as EngineCard;

function withLead(engine: FakeEngine): void {
  engine.board = [{ ...SHIPPING, title: "Pay with one press", activity: "idle", waitingCardId: TEST_CARD.id }];
  engine.crew = new Map([["9f2c1a7b", { id: "9f2c1a7b", key: "SHOP-9", title: "Pay with one press", status: "active", createdAt: AT, startedAt: AT, crew: [], waitsForTest: true, plan: { done: 5, of: 6 }, cost: { ownUsd: 14.1, totalUsd: 36.2, limitUsd: 50 } }]]);
  engine.open = [TEST_CARD];
}

test("a team lead's test card has its one button and no Decline, and words under it go to the lead", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, engine, screen: open }) => {
      const screen = await open();
      openOver(fake, GROUP, { main: popupOf({ kind: "card", cardId: TEST_CARD.id }) });
      const popup = screen.locator("[data-popup]");
      const tested = popup.getByRole("button", { name: /^I have tested it, it is done/ });
      await expect(tested).toHaveAttribute("title", /The team lead closes the ticket and ends/);
      await expect(popup.getByRole("button", { name: /Decline/ })).toHaveCount(0);
      await expect(screen.getByText("Team lead · Shop")).toBeVisible();
      await shots(page, fake, screen, info, "test-card");

      // A press on a card that has just come is held back for a moment.
      await aMoment(page, 1000);
      await popup.getByRole("textbox").fill("The second card is refused.");
      await popup.getByRole("button", { name: "Chat" }).click();
      await expect.poll(() => asked(engine, "inf:cards:reply").map((each) => each.slice(1, 3))).toEqual([[TEST_CARD.id, "The second card is refused."]]);
      await expect(tested).toBeEnabled();
      await tested.click();
      await expect.poll(() => asked(engine, "inf:cards:act").map((each) => each.slice(1, 3))).toEqual([[TEST_CARD.id, "tested"]]);
    },
    withLead,
  );
});

const step = (label: string, state: "done" | "current" | "next") => ({ label, short: label, state });

/** A team lead whose crew works, waits for it and stands still, one that finished, a program and a specialist. */
function withTeam(engine: FakeEngine): void {
  const task = (id: string, key: string, title: string, more: Partial<FakeEngine["board"][number]>, facts: Partial<EngineCrewFacts> & Pick<EngineCrewFacts, "cost">): void => {
    engine.tasks[id] = { key, title, project: "r-shop", closed: false, works: false };
    engine.board.push({ ...SHIPPING, id, key, title, waits: [], createdAt: SHIPPING.createdAt + engine.board.length, ...more });
    engine.crew.set(id, { id, key, title, status: "active", createdAt: AT, startedAt: AT, ...facts });
  };
  engine.board = [];
  engine.crew = new Map();
  engine.open = [];
  task("lead0021", "SHOP-21", "A dark theme for the whole shop", { activity: "idle", plan: { at: AT, items: [step("Agree on the look", "done"), step("Show a prototype", "done"), step("Name every colour", "current"), step("Bring it together", "next")] } }, { crew: ["old00022", "page0024", "pay00025", "mail0026"], plan: { done: 2, of: 4 }, cost: { ownUsd: 12.8, totalUsd: 31.4, limitUsd: 50 } });
  const member = { lead: "lead0021", cost: { ownUsd: 6.1, totalUsd: 6.1, limitUsd: 50 } };
  engine.crew.set("old00022", { ...member, id: "old00022", key: "SHOP-22", title: "Names for the colours", status: "done", createdAt: AT, startedAt: AT });
  engine.board.push({ ...SHIPPING, id: "old00022", key: "SHOP-22", title: "Names for the colours", status: "done", activity: null, closedAt: AT, waits: [] });
  task("page0024", "SHOP-24", "Product pages in dark", {}, { ...member, plan: { done: 1, of: 3, now: "Two fees" } });
  task("pay00025", "SHOP-25", "Basket and payment in dark", {}, { ...member, programs: [{ id: "prog0001", name: "Read every page once more", parts: 6, done: 4 }] });
  task("mail0026", "SHOP-26", "Order emails in dark", { activity: "idle" }, member);
  task("tax00031", "SHOP-31", "Which taxes apply abroad", {}, { specialist: "tax-advisor", cost: { ownUsd: 2.4, totalUsd: 2.4, limitUsd: null } });
}

const openTask = (fake: FakeHost, taskId: string): void => openOver(fake, GROUP, { main: popupOf({ kind: "task", projectId: "p-shop", taskId }) });

test("a team lead's popup shows its plan, team, cost and crew, and one of the crew opens from it and goes back to it", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, screen: open }) => {
      const screen = await open();
      openTask(fake, "lead0021");
      const lead = screen.getByRole("region", { name: "Team lead: SHOP-21 · Shop" });
      await expect(lead).toContainText("2 of 4 done");
      await expect(lead).toContainText("2 of 3 at work");
      await expect(lead).toContainText("$31.40 of $50");
      await expect(lead).toContainText("$12.80 itself, $18.60 its crew");
      await expect(lead.getByRole("button", { name: /^Back/ })).toHaveCount(0);
      const crew = lead.getByRole("listitem").getByRole("button");
      await expect(crew).toHaveCount(3);
      await expect(crew.nth(1)).toContainText("4 of 6");
      await expect(crew.nth(2)).toHaveAccessibleName("Order emails in dark, Crewmate, Waits for its team lead");
      await shots(page, fake, screen, info, "lead");
      await lead.getByText("1 finished").click();
      await expect(lead.getByRole("list", { name: "Finished" }).getByRole("button", { name: /^Names for the colours, Crewmate, Done/ })).toBeVisible();
      await shots(page, fake, screen, info, "lead-finished");

      const member = screen.getByRole("region", { name: "Crewmate: SHOP-25 · Shop" });
      await crew.nth(1).click();
      await expect(member).toContainText("Read every page once more");
      await expect(member).toContainText("about $6.10 of $50, its program included");
      await expect(member).toContainText("Its brief is at the start of its session.");
      await shots(page, fake, screen, info, "member");
      await member.getByRole("button", { name: "Back to SHOP-21, A dark theme for the whole shop" }).click();
      await expect(lead).toBeVisible();

      // Esc goes back too; a second one closes.
      await crew.nth(1).click();
      await expect(member).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(lead).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(lead).toHaveCount(0);

      // Opened by itself it has nothing to go back to, and still names its lead.
      openTask(fake, "pay00025");
      await expect(member.getByRole("button", { name: /^Back/ })).toHaveCount(0);
      await member.getByRole("button", { name: "A dark theme for the whole shop" }).click();
      await expect(lead).toBeVisible();
    },
    withTeam,
  );
});

test("a specialist's popup says its role and what it may", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, screen: open }) => {
      const screen = await open();
      openTask(fake, "tax00031");
      const popup = screen.getByRole("region", { name: "Specialist: Tax advisor · SHOP-31 · Shop" });
      await expect(popup).toContainText("It asks on a card before it sends, deletes or changes anything else.");
      await expect(popup.getByRole("button", { name: "Pause", exact: true })).toHaveAttribute("title", /Pause after the step it is on/);
      await shots(page, fake, screen, info, "specialist");
    },
    withTeam,
  );
});

test("Pause, Continue and Stop on a team lead say that they cover its crew", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, engine, news, screen: open }) => {
      const screen = await open();
      openTask(fake, "lead0021");
      const lead = screen.getByRole("region", { name: "Team lead: SHOP-21 · Shop" });
      await expect(lead.getByRole("button", { name: "Pause", exact: true })).toHaveAttribute("title", /Pause it and its crew, each after the step it is on/);
      await lead.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(lead).toContainText("Stop SHOP-21 and its crew of 3 now? Their sessions end at once. The tasks and their files stay.");
      await shots(page, fake, screen, info, "stop-lead");
      await page.keyboard.press("Escape");
      await expect(lead.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

      engine.waiting = ["lead0021", "page0024", "pay00025", "mail0026"].map((lane) => ({ lane, crashed: false, held: "paused" }));
      news("crew:holds");
      await expect(lead).toContainText("Paused by you, with its crew");
      await expect(lead.getByRole("button", { name: "Continue", exact: true })).toHaveAttribute("title", /Continue, with its crew/);
      await expect(lead).toContainText("0 of 3 at work");
      await expect(lead).toContainText("SHOP-25 · paused with its team lead");
      await shots(page, fake, screen, info, "paused-lead");
    },
    withTeam,
  );
});

test("a team lead at its cost limit shows that it holds the whole crew, and one that has given no work says so", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, screen: open }) => {
      const screen = await open();
      openTask(fake, "lead0021");
      const lead = screen.getByRole("region", { name: "Team lead: SHOP-21 · Shop" });
      await expect(lead).toContainText("At its cost limit");
      await expect(lead).toContainText("$50.70 of $50");
      await expect(lead).toContainText("SHOP-24 · stopped at its team lead’s cost limit");
      await shots(page, fake, screen, info, "cost-lead");

      openTask(fake, "lead0033");
      const fresh = screen.getByRole("region", { name: "Team lead: SHOP-33 · Shop" });
      await expect(fresh).toContainText("Nobody yet. It starts its crew once you have agreed on the plan.");
      await expect(fresh).toContainText("about $1.60 of $50");
      await expect(fresh.getByRole("button", { name: "Stop", exact: true })).toHaveAttribute("title", /Stop now and end the session/);
      await shots(page, fake, screen, info, "no-crew");
    },
    (engine) => {
      withTeam(engine);
      for (const [id, facts] of engine.crew) if (id === "lead0021" || facts.lead) engine.crew.set(id, { ...facts, cost: { ...facts.cost, ...(id === "lead0021" ? { totalUsd: 50.7 } : {}), heldBy: "lead0021" } });
      engine.board = engine.board.map((task) => ({ ...task, activity: task.activity && "idle" }));
      const plan = { at: AT, items: [step("Agree on the plan", "current"), step("Show a prototype", "next"), step("Bring it together", "next")] };
      engine.tasks.lead0033 = { key: "SHOP-33", title: "Customers write reviews", project: "r-shop", closed: false, works: false };
      engine.board.push({ ...SHIPPING, id: "lead0033", key: "SHOP-33", title: "Customers write reviews", waits: [], plan });
      engine.crew.set("lead0033", { id: "lead0033", key: "SHOP-33", title: "Customers write reviews", status: "active", createdAt: AT, startedAt: AT, crew: [], plan: { done: 0, of: 3 }, cost: { ownUsd: 1.6, totalUsd: 1.6, limitUsd: 50 } });
    },
  );
});

// The Owner's ask: to see which agent started an agent, told from who filed its task.
test("a task's popup names who started it and who filed it, and opens each that has a task", async ({ page }, info) => {
  await page.setViewportSize(WIDE);
  await withOwnCrew(
    page,
    async ({ fake, screen: open }) => {
      const screen = await open();
      const valueOf = (popup: Locator, name: string): Locator => popup.getByRole("definition").and(popup.locator(`dt:text-is("${name}") + dd`));
      openTask(fake, "tax00031");
      const specialist = screen.getByRole("region", { name: "Specialist: Tax advisor · SHOP-31 · Shop" });
      await expect(valueOf(specialist, "Started by")).toHaveText("Group Leader");
      await shots(page, fake, screen, info, "started-by");
      await valueOf(specialist, "Filed by").getByRole("button", { name: "SHOP-24 Product pages in dark" }).click();
      const member = screen.getByRole("region", { name: "Crewmate: SHOP-24 · Shop" });
      await expect(valueOf(member, "Filed by")).toHaveCount(0);
      await valueOf(member, "Started by").getByRole("button", { name: "SHOP-21 A dark theme for the whole shop" }).click();
      await expect(screen.getByRole("region", { name: "Team lead: SHOP-21 · Shop" })).toBeVisible();
    },
    (engine) => {
      withTeam(engine);
      const about = (id: string) => ({ id, key: engine.tasks[id]?.key ?? "", title: engine.tasks[id]?.title ?? "" });
      const more = (id: string, facts: Pick<EngineCrewFacts, "started" | "filed">): void => void Object.assign(engine.crew.get(id) ?? {}, facts);
      more("tax00031", { started: { is: "mate" }, filed: { is: "crewmate", task: about("page0024") } });
      more("page0024", { started: { is: "lead", task: about("lead0021") } });
    },
  );
});
