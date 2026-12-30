// The crew's two ways of working, switched by one line in the workspace's settings file: what a page left from the way
// that is off says, and what the backend of each way does with the work and the agents of the other. The backends are
// the built ones; no group is there, so the engine never starts.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type FrameLocator, test } from "@playwright/test";
import { cardFileText, cardPaths, createCard } from "pomade-kit/cards";

import manifest from "../app/manifest.json" with { type: "json" };
import { cardRoute } from "../src/cards/cardRoute";
import { MATE_LANE, SESSION_OF_ROUTE_START, SESSION_ROUTE_START } from "../src/engine/sessionApi";
import { FEE, PLAN, SHIPPING } from "../src/backend/engine/engineCards.fixture";
import { taskRecord } from "../src/tasks/record.fixture";
import { taskFileText, taskFolderOf } from "../src/tasks/record";
import { AGENT, AS_CREW } from "./support/crew";
import { GROUP, withOwnCrew } from "./support/ownCrew";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, NOTE, withCrewWindow } from "./support/window";

const TIMER = ["start", "--title", "Add a timer", "--goal", "A question closes after 30 seconds.", "--user-words", "Give them a clock!"];

const settingsOf = (crew: CrewWindow): string => join(crew.workspace, "Apps/pomade-crew/settings.json");

/** Which version of Crew the Owner was told of. */
const updateOf = (crew: Pick<CrewWindow, "state">): string => join(crew.state, "crew-update.json");

/** The backend starts anew with this in the settings file, and the window is loaded again. */
async function startsWith(crew: CrewWindow, text: string): Promise<void> {
  await crew.stopBackend();
  mkdirSync(dirname(settingsOf(crew)), { recursive: true });
  writeFileSync(settingsOf(crew), text);
  await crew.startBackend();
  await crew.page.reload();
}

function opened(crew: Pick<CrewWindow, "fake" | "page">, route: string, projectId: string = AGENT.projectId): FrameLocator {
  const { tabId } = crew.fake.openAppTab({ projectId, route });
  return crew.page.frameLocator(`[data-testid="tab-frame-${tabId}"]`);
}

test("a crewmate of the terminals is left as it is while the crew works in its own sessions, and goes on after", async ({ page }, info) => {
  await withCrewWindow(page, async (crew) => {
    // Without the engine's code nothing of an account is looked up either.
    await rm(join(crew.tmp, "app/engine"), { recursive: true, force: true });
    // Crew was used here before, and the settings say nothing.
    expect(JSON.parse(readFileSync(settingsOf(crew), "utf8"))).toEqual({ sessions: "terminals" });
    // T-072: no First Mate is there to tell of an update, so none is told of after a switch at the same version.
    expect(JSON.parse(readFileSync(updateOf(crew), "utf8"))).toEqual({ version: manifest.version, closed: true });
    expect(await crew.crew(TIMER)).toMatchObject({ exitCode: 0 });
    const tabId = crew.fake.agentTabs.find((tab) => tab.tabId !== AGENT.tabId)?.tabId ?? "";
    crew.fake.updateAgentTab(tabId, { sessionId: "c-1", state: "working" }, "first");
    const env = { POMADE_TAB_ID: tabId };
    const clock = /\((card-[a-z0-9-]+)\)/.exec((await crew.card(["emit", "--id", "clock", "--title", "Round or square?", "--body", "<p>The clock beside the question.</p>"], env)).stdout)?.[1] ?? "";
    await crew.put(NOTE);
    await expect(crew.panel.getByText("Round or square?")).toBeVisible();

    const text = '{\n  "crewmates": 3, "sessions": "own",\n  "mine": [1, 2]\n}\n';
    await startsWith(crew, text);
    expect(crew.log()).toContain("the crew works in its own sessions");
    await expect.poll(crew.log).toContain('"Add a timer" still has its tab');
    await expect(crew.panel.getByText("The new storefront header")).toBeVisible();
    await expect(crew.panel.getByText("Round or square?")).toHaveCount(0);
    const card = opened(crew, cardRoute(clock));
    await expect(card.getByRole("heading", { name: "This card is from the crew in Pomade’s terminals" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("card-of-terminals.png") });
    for (const refused of [await crew.task(["report", "--text", "Done.", "--summary", "Done."], tabId), await crew.crew(["list"], env), await crew.card(["emit", "--id", "colour", "--title", "Red?", "--body", "<p>Red or blue.</p>"], env)]) {
      expect(refused).toMatchObject({ exitCode: 1 });
      expect(refused.stdout).toContain("its branch and its cards are kept as they are");
    }
    expect((await crew.crew(["list"])).stdout).toContain("No agent in a terminal steers it");
    expect(crew.fake.sentAgentTexts).toEqual([]);
    expect(readFileSync(settingsOf(crew), "utf8")).toBe(text);

    // A damaged file is terminals.
    await startsWith(crew, '{"sessions": "own"');
    expect(crew.log()).toMatch(/settings\.json: it cannot be read: .+; the crew works in terminals/);
    await expect(crew.panel.getByText("Round or square?")).toBeVisible();
    expect((await crew.crew(["list"])).stdout).toContain("Add a timer");
    expect(await crew.task(["progress", "The clock runs."], tabId)).toMatchObject({ exitCode: 0 });

    const session = opened(crew, `${SESSION_ROUTE_START}${GROUP}/${MATE_LANE}`);
    await expect(session.getByText("This session is kept, and is here again when the crew works in its own sessions.")).toBeVisible();
    await page.screenshot({ path: info.outputPath("session-of-own.png") });
    await expect(opened(crew, `${SESSION_OF_ROUTE_START}5f0c`).getByText("This session is kept")).toBeVisible();
    const gone = opened(crew, cardRoute(FEE.id));
    await expect(gone.getByRole("heading", { name: "This card is not here any more" })).toBeVisible();
    const kept = join(crew.workspace, `Apps/pomade-crew/own-sessions/cards/project-shop/${PLAN.id}.card.json`);
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(kept, "{}");
    await expect(opened(crew, cardRoute(PLAN.id)).getByRole("heading", { name: "This card is not here now" })).toBeVisible();
  });
});

test("a workspace in which Crew was never used starts on Crew's own sessions, and again at the next start", async ({ page }) => {
  await withCrewWindow(
    page,
    async (crew) => {
      const settings = opened(crew, "settings");
      for (const _start of [1, 2]) {
        await expect(settings.getByRole("radio", { name: /^Crew’s own sessions/ })).toBeChecked();
        expect(readFileSync(settingsOf(crew), "utf8")).toBe('{\n  "sessions": "own"\n}\n');
        // The First Mate above the groups tells how they stand, and takes no messages. No engine's code is there to start.
        await expect.poll(() => crew.fake.callApi("firstMate.read", null, AS_CREW)).toMatchObject({ on: false, number: 0, sorting: [], requests: [], conversations: [], groups: [{ id: "g-side", engine: "failed", cards: [], working: [], finished: [] }] });
        expect(await crew.fake.callApi("firstMate.settings", null, AS_CREW)).toEqual({ on: false, model: { model: "haiku", effort: "low" }, ran: null, instructions: false });
        expect(await crew.fake.callApi("firstMate.document", { name: "CAPTAIN.md" }, AS_CREW)).toEqual({ status: "ok", path: "Apps/pomade-crew/first-mate/CAPTAIN.md", text: null, version: null });
        await crew.stopBackend();
        await crew.startBackend();
        await crew.page.reload();
      }
    },
    // Nobody signs in here.
    (crew) => rm(join(crew.tmp, "app/engine"), { recursive: true, force: true }),
    { unused: true, group: { id: "g-side", name: "Side projects" } },
  );
});

// T-072: one card on the First Mate's screen, counted on its row with the First Mate off, and closed for good.
test("after an update the First Mate tells of it, by a notice while its row is hidden, and a closed card stays closed after a restart", async ({ page }) => {
  await withCrewWindow(
    page,
    async (crew) => {
      const read = () => crew.fake.callApi("firstMate.read", null, AS_CREW);
      await expect.poll(read).toMatchObject({ on: false, number: 1, update: { from: "0.2.1", to: manifest.version } });
      await expect.poll(() => crew.fake.workspaceRowCount).toBe(1);
      const notices = () => crew.fake.notices.map(({ title }) => title);
      crew.fake.hideWorkspaceRow(true);
      await expect.poll(notices).toEqual([`Crew is updated to ${manifest.version}`]);
      crew.fake.hideWorkspaceRow(false);
      await expect.poll(notices).toEqual([]);

      await expect(opened(crew, "settings").getByRole("radio", { name: /^Crew’s own sessions/ })).toBeChecked();
      const screen = await (await screenPlace(page, crew.fake)).open({ screen: "workspace" });
      const card = screen.getByRole("group", { name: `Crew is updated to ${manifest.version}` });
      await expect(card).toContainText("from 0.2.1");
      await card.getByRole("button", { name: "Got it" }).click();
      await expect(card).toHaveCount(0);
      await expect.poll(() => crew.fake.workspaceRowCount).toBe(0);
      await crew.stopBackend();
      await crew.startBackend();
      await expect.poll(read).toMatchObject({ number: 0 });
      expect(await read()).not.toHaveProperty("update");
    },
    async (crew) => {
      await rm(join(crew.tmp, "app/engine"), { recursive: true, force: true });
      mkdirSync(crew.state, { recursive: true });
      writeFileSync(updateOf(crew), JSON.stringify({ version: "0.2.1", closed: true }));
    },
    { unused: true, group: { id: "g-side", name: "Side projects" } },
  );
});

test("the Group Leader's screen has its own work alone, and says that a task of the terminals is kept", async ({ page }, info) => {
  const task = taskRecord({ id: SHIPPING.id, key: "SHOP-1", projectId: "p-shop", groupId: GROUP, title: "Gift cards" });
  const cardId = `card-${SHIPPING.id}-colour`;
  await withOwnCrew(
    page,
    async (crew) => {
      const screen = await crew.screen();
      await expect(screen.getByText("Which shipping fee?").first()).toBeVisible();
      await expect(screen.getByText("Gift cards")).toHaveCount(0);
      await expect(screen.getByText("Gold or red?")).toHaveCount(0);
      expect(crew.fake.groupRowCounts).toEqual({ [GROUP]: 1 });
      expect(crew.fake.notices.map(({ key }) => key)).not.toContain(cardId);
      // The popup of a task the engine no longer has, and the terminals do.
      await screen.getByRole("button", { name: /^Shipping/ }).click();
      const popup = screen.getByRole("region", { name: /^Task/ });
      await expect(popup.getByRole("heading", { name: "Shipping" })).toBeVisible();
      crew.engine.board = [];
      crew.engine.tasks = {};
      crew.news("inf:tasks");
      await expect(popup.getByRole("heading", { name: "This task is from the crew in Pomade’s terminals" })).toBeVisible();
      await page.screenshot({ path: info.outputPath("task-of-terminals.png") });
      await expect(opened(crew, cardRoute(cardId), "p-shop").getByRole("heading", { name: "This card is from the crew in Pomade’s terminals" })).toBeVisible();
    },
    (engine, workspace) => {
      engine.open = [FEE];
      engine.board = [SHIPPING];
      const write = (path: string, text: string): void => {
        mkdirSync(dirname(join(workspace, path)), { recursive: true });
        writeFileSync(join(workspace, path), text);
      };
      write(`Apps/pomade-crew/tasks/${taskFolderOf(task)}/task.json`, taskFileText(task));
      const owner = { kind: "project", id: "p-shop" } as const;
      const made = createCard({ params: { id: "colour", title: "Gold or red?", body: "<p>Gold.</p>" }, writer: { role: "crewmate", session: "c-9", scope: task.id, taskId: task.id, meta: "SHOP-1" }, owner, now: Date.now(), newId: "a1" });
      if (!made.ok || made.kind !== "card") throw new Error("no card was made");
      write(`Apps/pomade-crew/cards/${cardPaths({ owner, cardId }).card}`, cardFileText(made.saved));
    },
  );
});
