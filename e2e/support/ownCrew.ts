// Crew's screens while the crew works in its own sessions: the real page and the backend's real answers over an engine
// that stands in for the core, whose answers have the core's shapes (`src/backend/engine/engineCards.fixture.ts`).

import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { FrameLocator, Page } from "@playwright/test";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import { connect } from "pomade-kit/sdk";
import { runnerImport } from "vite";

import manifest from "../../app/manifest.json" with { type: "json" };
import { type FakeEngine, fakeEngine } from "../../src/backend/engine/engineCards.fixture";
import type * as Engines from "../../src/backend/engine/engines";
import type * as Screens from "../../src/backend/engine/screens";
import { gitOf } from "../../src/backend/git";
import { APP_PORT } from "./ports";

const root = fileURLToPath(new URL("../..", import.meta.url));
/** A module of the backend as its build has it: the ported process it reaches into has names only Vite resolves. */
const load = async <T>(path: string): Promise<T> =>
  (await runnerImport<T>(join(root, path), { configFile: false, root, logLevel: "error", resolve: { alias: [{ find: /^@shared\//, replacement: join(root, "src/process/ported/shared/") }] } })).module;

export const GROUP = "g-shop";

export type OwnCrew = {
  fake: FakeHost;
  engine: FakeEngine;
  page: Page;
  panel: FrameLocator;
  /** The tab in front, once there is one. */
  tab: FrameLocator;
  /** The engine tells that this changed. */
  news(channel?: string, payload?: unknown): void;
};

export async function withOwnCrew(page: Page, use: (crew: OwnCrew) => Promise<void>, before: (engine: FakeEngine) => void): Promise<void> {
  const tmp = await realpath(await mkdtemp(join(tmpdir(), "crew-own-")));
  const fake = createFakeHost({ manifest, workspaceRoot: tmp, groups: [{ id: GROUP, name: "Side projects" }], projects: [{ id: "p-shop", name: "Shop", root: "Projects/shop", group: GROUP }] });
  const engine = fakeEngine(GROUP, "Side projects");
  before(engine);
  const connected = await connect({ transport: fake.transport });
  if (connected.status !== "connected") throw new Error(`the fake host said ${connected.status}`);
  const { host } = connected;
  const [{ crewScreens }, { STARTED_NEWS }] = await Promise.all([load<typeof Screens>("src/backend/engine/screens.ts"), load<typeof Engines>("src/backend/engine/engines.ts")]);
  const screens = crewScreens({ workspace: tmp, state: join(tmp, "app-state", manifest.id), git: gitOf(), host: () => host, running: () => [engine.running], say: () => {} });
  await host.api.serve(screens.handlers);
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
      page,
      panel: page.frameLocator('[data-testid="panel-frame-crew"]'),
      tab: page.frameLocator('[data-testid^="tab-frame-"]:visible'),
      news: (channel = "inf:cards", payload = null) => screens.heard(GROUP, channel, payload),
    });
  } finally {
    await relay.close();
    screens.stop();
    host.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
