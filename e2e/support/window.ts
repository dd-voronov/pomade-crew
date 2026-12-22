// Pomade's window as the kit draws it, over a running Crew: the strip, the side panel and the tabs hold
// Crew's real frames, which reach its real backend through the same fake host.

import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { FrameLocator, Page } from "@playwright/test";
import { cardFileText, parseCardFile, type SavedCard } from "pomade-kit/cards";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import type { JsonValue } from "pomade-kit/protocol";

import manifest from "../../app/manifest.json" with { type: "json" };
import { AGENTS_APP, type ProjectRoster, ROSTER_OPTIONS } from "../../src/tasks/projectRoster";
import { AGENT, type CrewWorld, type CrewWorldOptions, createCrewWorld } from "./crew";
import { APP_PORT } from "./ports";

export type CrewWindow = CrewWorld & {
  page: Page;
  panel: FrameLocator;
  /** The card's id as the command prints it. */
  put(args: string[]): Promise<string>;
  /** Changes a card's file by another hand, as a sync or another Mac would. */
  rewrite(cardId: string, change: (saved: SavedCard) => SavedCard): Promise<void>;
  /** The card's file as it is now. */
  saved(cardId: string): Promise<SavedCard>;
  /** A picture file in the folder the command runs in. */
  writePicture(name: string): Promise<void>;
  /** A file in the project's cards folder, whatever it holds. */
  writeCardFile(name: string, text: string): Promise<void>;
  /**
   * Reloads the window with frames that can be made deaf: `deafen` keeps from a frame, the card's tab by default, what is told to it
   * from then on, as a frame misses what comes in the same moment as a press.
   */
  withDeafFrames(): Promise<{ deafen(frame?: FrameLocator): Promise<void> }>;
  /** Pomade restarts with every tab it had, and its window is loaded anew. */
  restartWindow(startId: string): Promise<void>;
  /** The project's tab with a card or the settings, once there is one. */
  tab(): FrameLocator;
};

export async function withCrewWindow(page: Page, use: (crew: CrewWindow) => Promise<void>, before?: (world: CrewWorld) => void | Promise<void>, options?: CrewWorldOptions): Promise<void> {
  const world = await createCrewWorld(options);
  const showWindow = () => {
    world.fake.setActiveProject(AGENT.projectId);
    return serveFrameRelay(world.fake, { app: `http://localhost:${APP_PORT}/` });
  };
  await before?.(world);
  let relay = await showWindow();
  const folder = join(world.cards, `project-${AGENT.projectId}`);
  const savedCard = async (cardId: string): Promise<SavedCard> => {
    const path = join(folder, `${cardId}.card.json`);
    const read = parseCardFile(await readFile(path, "utf8"));
    if (read.status !== "ok") throw new Error(`${path}: ${read.status}`);
    return read.saved;
  };
  const replace = async (path: string, text: string) => {
    await writeFile(`${path}.tmp`, text);
    await rename(`${path}.tmp`, path);
  };
  const tab = (): FrameLocator => {
    const shown = world.fake.appTabs.find(({ icon }) => icon === undefined);
    if (!shown) throw new Error("no tab with a card is open");
    return page.frameLocator(`[data-testid="tab-frame-${shown.tabId}"]`);
  };
  try {
    await world.startBackend();
    await page.goto(relay.url);
    await use({
      ...world,
      get fake() {
        return world.fake;
      },
      page,
      panel: page.frameLocator('[data-testid="panel-frame-crew"]'),
      async put(args) {
        const { stdout } = await world.card(["emit", ...args]);
        const id = /\((card-[a-z0-9-]+)\)/.exec(stdout)?.[1];
        if (!id) throw new Error(`no card: ${stdout}`);
        return id;
      },
      async rewrite(cardId, change) {
        await replace(join(folder, `${cardId}.card.json`), cardFileText(change(await savedCard(cardId))));
      },
      saved: savedCard,
      async writePicture(name) {
        await writeFile(join(world.tmp, name), await page.screenshot({ clip: { x: 0, y: 0, width: 480, height: 200 } }));
      },
      writeCardFile: (name, text) => replace(join(folder, name), text),
      async withDeafFrames() {
        // It listens before the app does.
        await page.addInitScript(() => {
          window.addEventListener("message", (event: MessageEvent<{ type?: string } | null>) => {
            if (event.data?.type === "event" && document.documentElement.dataset.deaf !== undefined) event.stopImmediatePropagation();
          });
        });
        await page.reload();
        return { deafen: (frame = tab()) => frame.locator("html").evaluate((root) => void (root.dataset.deaf = "")) };
      },
      async restartWindow(startId) {
        await relay.close();
        await world.restartPomade(startId, { tabs: true });
        relay = await showWindow();
        await page.goto(relay.url);
      },
      tab,
    });
  } finally {
    await relay.close();
    await world.dispose();
  }
}

/**
 * What the Agents app answers with four Claude agents and Codex. `left` is what each model of the first three has:
 * a share, or the time it is used up until; `claude-personal` has room. `efforts` are those of a model that does not take them all.
 */
export function projectRoster(left: Record<string, number | string>, efforts: Record<string, string[]> = {}): ProjectRoster {
  const usedUp = (resetsAt: string) => ({ code: "used-up", resetsAt, reason: "Nothing is left of it." });
  const models = (of: Record<string, number | string>) =>
    Object.entries(of).map(([model, has]) => ({
      model,
      name: `${model.charAt(0).toUpperCase()}${model.slice(1)}`,
      efforts: efforts[model] ?? ["low", "medium", "high", "xhigh", "max"],
      blocked: typeof has === "string" ? usedUp(has) : null,
      leftPercent: typeof has === "string" ? null : has,
    }));
  const agent = (id: string, account: string, of: Record<string, number | string>) => ({ agent: id, name: id, provider: "claude", account, blocked: null, models: models(of) });
  const second = Object.fromEntries(Object.keys(left).map((model) => [model, model === "fable" ? 74 : 91]));
  return {
    agents: [
      agent("claude", "account-1", left),
      agent("claude-coder", "account-1", left),
      agent("claude-libra", "account-1", left),
      agent("claude-personal", "account-2", second),
      { agent: "codex", name: "codex", provider: "codex", account: null, blocked: { code: "codex-unsupported", resetsAt: null, reason: "Codex is not chosen." }, models: null },
    ],
    accounts: [
      { id: "account-1", name: "Main", plan: "max" },
      { id: "account-2", name: null, plan: "team" },
    ],
  };
}

export type SettingsWindow = {
  fake: FakeHost;
  /** Crew's settings, in its tab. */
  settings: FrameLocator;
  /** What each ask of the project roster was made with. */
  asked: unknown[];
  /** The Agents app gives this answer from now on, and with `event` tells of a change. */
  answers(answer: () => unknown, event?: "roster.changed" | "limits.changed" | "models.changed"): void;
};

/** The settings with the Agents app answering `roster`, or without that app; no backend of Crew's runs. */
export async function withSettingsWindow(page: Page, roster: ProjectRoster | "absent", use: (window: SettingsWindow) => Promise<void>, state: Record<string, JsonValue> = {}): Promise<void> {
  let answer: () => unknown = () => roster;
  const asked: unknown[] = [];
  const options = (params: unknown): JsonValue => {
    asked.push(params);
    return answer() as JsonValue;
  };
  const fake = createFakeHost({
    manifest,
    projects: [{ id: AGENT.projectId, name: "QuizLab", root: "Projects/quizlab" }],
    activeProject: AGENT.projectId,
    state,
    apps: roster === "absent" ? {} : { [AGENTS_APP]: { [ROSTER_OPTIONS]: options } },
  });
  const { tabId } = fake.openAppTab({ route: "settings" });
  const relay = await serveFrameRelay(fake, { app: `http://localhost:${APP_PORT}/` });
  try {
    await page.goto(relay.url);
    await use({
      fake,
      settings: page.frameLocator(`[data-testid="tab-frame-${tabId}"]`),
      asked,
      answers(next, event) {
        answer = next;
        if (event) fake.emitEvent(`${AGENTS_APP}:${event}`, { epoch: "e", revision: 1 });
      },
    });
  } finally {
    await relay.close();
  }
}

const LEVELS = {
  blast: ["medium", "Touches the order form and the shared price formatter."],
  behavior: ["low", "Same fields and same steps; only the messages changed."],
  undo: ["low", "A plain revert; no saved data changes shape."],
  evidence: ["medium", "Unit and form tests pass; no order was placed end to end."],
  sensitivity: ["high", "Reads the customer's address and phone number before payment."],
  novelty: ["low", "Follows the pattern of the contact form."],
  deps: ["low", "No new packages."],
};

/** A file the card offers; the command cannot attach one yet, so a spec writes it into the card. */
export const withFile = (saved: SavedCard): SavedCard => ({ ...saved, card: { ...saved.card, files: [{ id: `report-${"0".repeat(32)}`, name: "report.pdf", bytes: 120_000, sha256: "0".repeat(64), path: "report.pdf", kind: "pdf" }] } });

/** The same card again, with what its agent says to it in the card's thread. */
export const withReply = (card: string[], reply: string): string[] => [...card, "--reply", reply];

/** Cards as an agent emits them, one a kind. */
export const NOTE = ["--id", "note", "--title", "The new storefront header is live on staging", "--body", "<p>The header now carries the opening hours and the basket in one row. Nothing waits on you here.</p>"];

export const DECISION = [
  "--id",
  "decision",
  "--title",
  "Which flour supplier goes on the checkout page?",
  "--body",
  `<p>The checkout page says where the flour comes from. The current supplier stops delivering in January.</p>
<fieldset><legend>Which supplier should the checkout page name?</legend>
<label><input type="radio" name="supplier" value="mill" data-inf-recommended required> Old Mill Flour. Local, delivers twice a week.</label>
<label><input type="radio" name="supplier" value="grain"> Grain &amp; Co. Cheapest, delivers on Mondays only.</label>
<label><input type="radio" name="supplier" value="keep" data-inf-current> Keep the current supplier.</label>
<label><input type="radio" name="supplier" value="other" data-inf-write-in> Something else</label></fieldset>`,
  "--actions-json",
  JSON.stringify([
    { id: "go", label: "Go with these", default: true },
    { id: "ask", label: "Ask both again" },
  ]),
];

/** Questions of each sort: one that needs an answer, and three that send their default when left alone. */
export const ORDER = [
  "--id",
  "order",
  "--title",
  "What goes into the January order?",
  "--body",
  `<fieldset><legend>Which supplier?</legend>
<label><input type="radio" name="supplier" value="mill" data-inf-recommended required> Old Mill Flour</label>
<label><input type="radio" name="supplier" value="grain" data-inf-current> Grain &amp; Co</label>
<label><input type="radio" name="supplier" value="other" data-inf-write-in> Something else</label></fieldset>
<fieldset><legend>How many bags?</legend>
<label><input type="radio" name="bags" value="two" data-inf-recommended> Two bags</label>
<label><input type="radio" name="bags" value="four"> Four bags</label>
<label><input type="radio" name="bags" value="other" data-inf-write-in> Something else</label></fieldset>
<fieldset><legend>What else comes along?</legend>
<label><input type="checkbox" name="extras" value="yeast" data-inf-recommended> Yeast</label>
<label><input type="checkbox" name="extras" value="salt"> Sea salt</label>
<label><input type="checkbox" name="extras" value="other" data-inf-write-in> Something else</label></fieldset>
<p><label for="day">Which day?</label> <select id="day" name="day"><option value="">Choose</option><option value="mon">Monday</option><option value="thu" data-inf-recommended>Thursday</option><option value="other" data-inf-write-in>Something else</option></select></p>`,
  "--actions-json",
  JSON.stringify([
    { id: "order", label: "Order it", default: true },
    { id: "later", label: "Ask me on Friday" },
  ]),
];

export const MERGE = [
  "--id",
  "merge",
  "--title",
  "Merge the order form rewrite",
  "--body",
  `<h3>Why</h3><p>A customer saw only "Something is wrong" when a field was off, and the form lost what they typed when a step failed.</p>
<h3>What changed</h3><ul><li>The form checks each field as the customer leaves it, and says what to fix in plain words.</li>
<li>Prices on the form come from the shared formatter, so <code>12,50 €</code> reads the same here and in the basket.</li>
<li>The pickup time list no longer offers hours when the bakery is closed.</li>
<li>A failed payment returns to the form with every field still filled in.</li></ul>
<h3>Before</h3><p>One red line above the form, whatever was wrong. A failed payment opened an empty form.</p>
<h3>After</h3><p data-inf-no-picture>The words stand beside the field they are about, and the form keeps what was typed.</p>
<h3>What I checked</h3><ul><li>64 unit tests and 9 form tests pass.</li>
<li>Filled the form by hand in the preview with a wrong postcode, an empty phone and a past pickup time.</li>
<li><strong>Not checked:</strong> a real payment. The preview has no payment keys, so no order went through end to end.</li></ul>
<h3>What to look at</h3><p>The address and phone are read before payment to check the delivery area. They are not saved until the order is paid, but this is the part worth a second pair of eyes.</p>
<details><summary>How to take it back</summary><p>Revert the merge. Nothing saved changes shape.</p></details>`,
  "--actions-json",
  '[{"id":"merge","effect":{"kind":"merge","after":"close"}}]',
  "--required-actions-json",
  JSON.stringify([
    {
      id: "test-order",
      title: "Place one test order",
      target: "the live shop",
      consequence: "Only a real payment shows the whole path works. Refund it from the payments page afterwards.",
      whyOnlyYou: "It takes your own card",
      instructions: ["Order one loaf in the live shop.", "Refund it."],
      criterion: "The order shows as paid.",
      prerequisites: [],
      completion: { kind: "manual", label: "Placed" },
    },
  ]),
  "--risk",
  JSON.stringify(Object.fromEntries(Object.entries(LEVELS).map(([name, [level, why]]) => [name, { level, why }]))),
];
