// Crew's screens while the crew works in its own sessions: the real page and the backend's real answers over an engine
// that stands in for the core, whose answers have the core's shapes (`src/backend/engine/engineCards.fixture.ts`).

import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { FrameLocator, Page } from "@playwright/test";
import { createFakeHost, type FakeBrowserOptions, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import type { BrowserHandle, JsonValue, ProjectIcon } from "pomade-kit/protocol";
import { connect } from "pomade-kit/sdk";
import { runnerImport } from "vite";

import manifest from "../../app/manifest.json" with { type: "json" };
import { type FakeEngine, fakeEngine } from "../../src/backend/engine/engineCards.fixture";
import type * as Engines from "../../src/backend/engine/engines";
import type * as LeftOutWork from "../../src/backend/engine/leftOutWork";
import type * as OwnersFiles from "../../src/backend/engine/ownersFiles";
import type * as ReadOnlyFolders from "../../src/backend/engine/readOnlyFolders";
import type * as Screens from "../../src/backend/engine/screens";
import type * as Terminals from "../../src/backend/engine/terminalsCrew";
import { gitOf } from "../../src/backend/git";
import { groupDocuments } from "../../src/backend/groupDocuments";
import { ENGINE_METHODS } from "../../src/engine/api";
import { browserKey } from "../../src/engine/browserKeys";
import { MATE_METHODS } from "../../src/mates/api";
import { APP_PORT } from "./ports";
import { screenPlace } from "./screenPlace";

const root = fileURLToPath(new URL("../..", import.meta.url));
/** A module of the backend as its build has it: the ported process it reaches into has names only Vite resolves. */
const load = async <T>(path: string): Promise<T> =>
  (await runnerImport<T>(join(root, path), { configFile: false, root, logLevel: "error", resolve: { alias: [{ find: /^@shared\//, replacement: join(root, "src/process/ported/shared/") }] } })).module;

const ICONS: Readonly<Record<string, ProjectIcon>> = { "p-shop": { kind: "emoji", text: "🛒" }, "p-quiz": { kind: "emoji", text: "🧠" } };

export const GROUP = "g-shop";

export type OwnCrew = {
  fake: FakeHost;
  engine: FakeEngine;
  /** What the crew may not write to now. */
  lock: ReadOnlyFolders.ReadOnlyLock;
  page: Page;
  panel: FrameLocator;
  /** The tab in front, once there is one. */
  tab: FrameLocator;
  /** The screen of the group's first mate, brought to the front. */
  screen(): Promise<FrameLocator>;
  /** A crewmate opens a page in Pomade; with `ask` it stops there and asks the Owner for help. */
  opensPage(task: string, url: string, ask?: { reason: string; after: string }): Promise<BrowserHandle>;
  /** The task is over, and its page with it. */
  closesPage(task: string): Promise<void>;
  /** The engine tells that this changed. */
  news(channel?: string, payload?: unknown): void;
};

export async function withOwnCrew(page: Page, use: (crew: OwnCrew) => Promise<void>, before: (engine: FakeEngine, workspace: string) => void, browsers: FakeBrowserOptions | false = {}): Promise<void> {
  const tmp = await realpath(await mkdtemp(join(tmpdir(), "crew-own-")));
  const engine = fakeEngine(GROUP, "Side projects");
  before(engine, tmp);
  const { id, name, projects } = engine.running.group;
  const fake = createFakeHost({ manifest, browsers, workspaceRoot: tmp, groups: [{ id: GROUP, name: "Side projects" }], projects: projects.map((project) => ({ ...project, group: GROUP, icon: ICONS[project.id] ?? null })) });
  const connected = await connect({ transport: fake.createTransport({ surface: "backend" }) });
  if (connected.status !== "connected") throw new Error(`the fake host said ${connected.status}`);
  const { host } = connected;
  const list = () => Promise.resolve({ groups: [{ id, name, projects }], ungrouped: [] });
  const [{ crewScreens }, { ownersFiles }, { HOLDS_NEWS, STARTED_NEWS }, { terminalsCrew }, { leftOutWork }, { readOnlyLock }] = await Promise.all([
    load<typeof Screens>("src/backend/engine/screens.ts"),
    load<typeof OwnersFiles>("src/backend/engine/ownersFiles.ts"),
    load<typeof Engines>("src/backend/engine/engines.ts"),
    load<typeof Terminals>("src/backend/engine/terminalsCrew.ts"),
    load<typeof LeftOutWork>("src/backend/engine/leftOutWork.ts"),
    load<typeof ReadOnlyFolders>("src/backend/engine/readOnlyFolders.ts"),
  ]);
  const state = join(tmp, "app-state", manifest.id);
  const screens = crewScreens({ workspace: tmp, state, terminals: terminalsCrew({ workspace: tmp, mates: { groups: () => [], read: () => ({ waiting: [], told: [], answered: {} }) } }), endedAt: () => 0, git: gitOf(), host: () => host, running: () => [engine.running], account: { read: () => Promise.resolve(engine.account), tryAgain: () => {} }, say: () => {} });
  const lock = readOnlyLock({ workspace: tmp, engineFolder: join(tmp, engine.running.data), state: join(state, "read-only"), projects: () => projects, git: gitOf(), say: () => {} });
  await lock.refresh();
  /** The choice as `clearing.ts` keeps it, for a branch that has none of these files yet. */
  const choose = (back: boolean) => (_task: string, chosen: readonly { path: string; hash: string }[]) => {
    const isChosen = (file: (typeof engine.leftOut)[number]): boolean => file.back !== back && chosen.some(({ path, hash }) => path === file.path && hash === file.hash);
    const found = engine.leftOut.filter(isChosen);
    engine.leftOut = engine.leftOut.map((file) => (isChosen(file) ? { ...file, back, waits: !file.waits } : file));
    return found;
  };
  const leftOut = leftOutWork({ engineOf: () => ({ engine: engine.running.engine, clearing: { leftOut: () => engine.leftOut, putBack: choose(true), leaveOut: choose(false) } }), changed: (groupId) => screens.heard(groupId, "inf:cards", null) });
  const files = ownersFiles({ workspace: tmp, git: gitOf(), documents: groupDocuments(tmp), groups: list, reread: () => {}, accessChanged: lock.refresh, say: () => {} });
  files.connected(host);
  const { goOn: sendOn, halt } = engine.running;
  // An engine's holds tell of every change.
  const held = (): void => screens.heard(GROUP, HOLDS_NEWS, null);
  engine.running.goOn = (lane) => {
    sendOn(lane);
    held();
  };
  engine.running.halt = (as, lane) => {
    const done = halt(as, lane);
    held();
    return done;
  };
  const goOn = (params: JsonValue): Promise<JsonValue> => {
    engine.running.goOn((params as { lane?: string }).lane);
    return Promise.resolve(null);
  };
  await host.api.serve({ ...screens.handlers, ...files.handlers, ...leftOut.handlers, [ENGINE_METHODS.continue]: goOn, [MATE_METHODS.past]: () => Promise.resolve({ conversations: [] }) });
  await screens.connected(host);
  screens.heard(GROUP, STARTED_NEWS, null);
  screens.started();
  fake.setActiveProject("p-shop");
  const relay = await serveFrameRelay(fake, { app: `http://localhost:${APP_PORT}/` });
  try {
    await page.goto(relay.url);
    await use({
      fake,
      engine,
      lock,
      page,
      panel: page.frameLocator('[data-testid="panel-frame-crew"]'),
      tab: page.frameLocator('[data-testid^="tab-frame-"]:visible'),
      screen: async () => (await screenPlace(page, fake)).open(GROUP),
      async opensPage(task, url, ask) {
        const key = browserKey(GROUP, task);
        await host.browsers.run({ key, op: "navigate", input: { url }, title: engine.tasks[task]?.title ?? task, projectId: "p-shop", saveTo: join(tmp, "Apps/pomade-crew/pages", task) });
        if (ask) await host.browsers.request({ key, site: new URL(url).host, ...ask, signIn: true });
        const fact = await host.browsers.get(key);
        if (!fact) throw new Error(`no page of ${task}`);
        return fact.handle;
      },
      closesPage: (task) => host.browsers.close(browserKey(GROUP, task)),
      news: (channel = "inf:cards", payload = null) => screens.heard(GROUP, channel, payload),
    });
  } finally {
    await relay.close();
    screens.stop();
    files.stop();
    lock.stop();
    host.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
