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
import type * as ClosedTaskNews from "../../src/backend/engine/closedTaskNews";
import type * as KeptWorks from "../../src/backend/engine/keptWork";
import type * as LeftOutWork from "../../src/backend/engine/leftOutWork";
import type * as OwnMates from "../../src/backend/engine/ownMates";
import type * as OwnersFiles from "../../src/backend/engine/ownersFiles";
import type * as ProjectChoices from "../../src/backend/engine/projectChoices";
import type * as ReadOnlyFolders from "../../src/backend/engine/readOnlyFolders";
import type * as Screens from "../../src/backend/engine/screens";
import type * as SessionFiles from "../../src/backend/engine/sessionFiles";
import type * as SessionView from "../../src/backend/engine/sessionView";
import type * as Terminals from "../../src/backend/engine/terminalsCrew";
import { mergeAloneChoice } from "../../src/backend/engine/mergeAlone";
import { gitOf } from "../../src/backend/git";
import { groupDocuments } from "../../src/backend/groupDocuments";
import { CLOCK_CHANGED, type HourCycle } from "../../src/clock";
import { ENGINE_METHODS } from "../../src/engine/api";
import { browserKey } from "../../src/engine/browserKeys";
import { MERGE_ALONE_CHANGED } from "../../src/engine/mergeAlone";
import { WORK_CHANGED } from "../../src/engine/workApi";
import { stageClock } from "./clock";
import { gitEnv } from "./keptRepos";
import { APP_PORT } from "./ports";
import { screenPlace } from "./screenPlace";
import { telling } from "./telling";

const root = fileURLToPath(new URL("../..", import.meta.url));
/** A module of the backend as its build has it: the ported process it reaches into has names only Vite resolves. */
const load = async <T>(path: string): Promise<T> =>
  (await runnerImport<T>(join(root, path), { configFile: false, root, logLevel: "error", resolve: { alias: [{ find: /^@shared\//, replacement: join(root, "src/process/ported/shared/") }] } })).module;

const ICONS: Readonly<Record<string, ProjectIcon>> = { "p-shop": { kind: "emoji", text: "🛒" }, "p-quiz": { kind: "emoji", text: "🧠" } };

export const GROUP = "g-shop";

/** The methods about work in the projects, `work.kept` and the others of `keptWork.ts` and `projectChoices.ts`. */
export type OwnWork = {
  /** Every call with its parameters. */
  asked: [method: string, params: JsonValue][];
  /** What a method does in place of answering, by its name. */
  instead: Record<string, () => Promise<JsonValue>>;
  /** Asks as another of Crew's frames does. */
  ask(method: string, params: JsonValue): Promise<JsonValue>;
};

export type OwnCrew = {
  fake: FakeHost;
  engine: FakeEngine;
  /** What the crew may not write to now. */
  lock: ReadOnlyFolders.ReadOnlyLock;
  work: OwnWork;
  /** The workspace's folder. */
  workspace: string;
  page: Page;
  panel: FrameLocator;
  /** The tab in front, once there is one. */
  tab: FrameLocator;
  /** The screen of the group's leader, brought to the front, at the route if one is given. */
  screen(route?: string): Promise<FrameLocator>;
  /** A crewmate opens a page in Pomade; with `ask` it stops there and asks the Owner for help. */
  opensPage(task: string, url: string, ask?: { reason: string; after: string }): Promise<BrowserHandle>;
  /** The task is over, and its page with it. */
  closesPage(task: string): Promise<void>;
  /** The Mac shows its times this way from now on. */
  showsHours(hours: HourCycle): Promise<void>;
  /** The account is another one now than it was. */
  accountChanged(): void;
  /** The engine tells that this changed. */
  news(channel?: string, payload?: unknown): void;
};

export async function withOwnCrew(page: Page, use: (crew: OwnCrew) => Promise<void>, before: (engine: FakeEngine, workspace: string) => void | Promise<void>, browsers: FakeBrowserOptions | false = {}, isPassed: (groupId: string, askId: string) => boolean = () => false): Promise<void> {
  const tmp = await realpath(await mkdtemp(join(tmpdir(), "crew-own-")));
  const engine = fakeEngine(GROUP, "Side projects");
  await before(engine, tmp);
  const { id, name, projects } = engine.running.group;
  const fake = createFakeHost({ manifest, browsers, workspaceRoot: tmp, groups: [{ id: GROUP, name: "Side projects" }], projects: projects.map((project) => ({ ...project, group: GROUP, icon: ICONS[project.id] ?? null })) });
  const connected = await connect({ transport: fake.createTransport({ surface: "backend" }) });
  if (connected.status !== "connected") throw new Error(`the fake host said ${connected.status}`);
  const { host } = connected;
  const { tell, over } = telling(host);
  const list = () => Promise.resolve({ groups: [{ id, name, projects }], ungrouped: [] });
  const [{ crewScreens }, { ownersFiles }, { HOLDS_NEWS, STARTED_NEWS }, { terminalsCrew }, { leftOutWork }, { readOnlyLock }, { keptWorks }, { projectChoices }, { closedTaskNews }, { ownMates }, { sessionView }, { sessionFiles }] = await Promise.all([
    load<typeof Screens>("src/backend/engine/screens.ts"),
    load<typeof OwnersFiles>("src/backend/engine/ownersFiles.ts"),
    load<typeof Engines>("src/backend/engine/engines.ts"),
    load<typeof Terminals>("src/backend/engine/terminalsCrew.ts"),
    load<typeof LeftOutWork>("src/backend/engine/leftOutWork.ts"),
    load<typeof ReadOnlyFolders>("src/backend/engine/readOnlyFolders.ts"),
    load<typeof KeptWorks>("src/backend/engine/keptWork.ts"),
    load<typeof ProjectChoices>("src/backend/engine/projectChoices.ts"),
    load<typeof ClosedTaskNews>("src/backend/engine/closedTaskNews.ts"),
    load<typeof OwnMates>("src/backend/engine/ownMates.ts"),
    load<typeof SessionView>("src/backend/engine/sessionView.ts"),
    load<typeof SessionFiles>("src/backend/engine/sessionFiles.ts"),
  ]);
  const state = join(tmp, "app-state", manifest.id);
  const mates = ownMates({ state, shelf: { put: () => {}, go: () => {} }, say: () => {} });
  const sentFiles = sessionFiles();
  const screens = crewScreens({ workspace: tmp, state, files: sentFiles, terminals: terminalsCrew({ workspace: tmp, mates: { groups: () => [], read: () => ({ waiting: [], told: [], answered: {} }) } }), endedAt: mates.endedAt, isPassed, git: gitOf(), host: () => host, running: () => [engine.running], account: { read: () => Promise.resolve(engine.account), tryAgain: () => {} }, say: () => {} });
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
  const workChanged = (): void => tell(WORK_CHANGED);
  const engineOf = (groupId: string) => (groupId === GROUP ? { group: engine.running.group, engine: engine.running.engine, lock } : undefined);
  const ofWork = { ...keptWorks({ workspace: tmp, engineOf, git: gitOf(), changed: workChanged, env: gitEnv(tmp) }).handlers, ...projectChoices({ workspace: tmp, git: gitOf(), engineOf }).handlers };
  const asked: OwnWork["asked"] = [];
  const instead: OwnWork["instead"] = {};
  const workHandlers = Object.fromEntries(
    Object.entries(ofWork).map(([method, handler]): [string, typeof handler] => [
      method,
      (params, context) => {
        asked.push([method, params]);
        return instead[method]?.() ?? handler(params, context);
      },
    ]),
  );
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
  const clock = stageClock();
  const sessions = sessionView({
    workspace: tmp,
    files: sentFiles,
    engineOf: (groupId) => (groupId === GROUP ? engine.running : undefined),
    engines: () => ({ running: [GROUP], starting: false }),
    written: { list: () => [], sessions: () => [] },
    ended: (groupId, at) => mates.fresh(groupId, engine.running.engine.sessions, at),
    say: () => {},
  });
  sessions.connected(host);
  const mergeAlone = mergeAloneChoice({ workspace: tmp, state, hasGroup: (groupId) => Promise.resolve(groupId === GROUP), changed: () => tell(MERGE_ALONE_CHANGED), say: () => {} });
  await host.api.serve({ ...clock.handlers, ...mergeAlone.handlers, ...screens.handlers, "firstMate.looked": () => null, ...files.handlers, ...leftOut.handlers, ...workHandlers, [ENGINE_METHODS.continue]: goOn, ...sessions.handlers });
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
      work: { asked, instead, ask: (method, params) => host.apps.call(manifest.id, method, params) },
      workspace: tmp,
      page,
      panel: page.frameLocator('[data-testid="panel-frame-crew"]'),
      tab: page.frameLocator('[data-testid^="tab-frame-"]:visible'),
      screen: async (route) => (await screenPlace(page, fake)).open(GROUP, route),
      async opensPage(task, url, ask) {
        const key = browserKey(GROUP, task);
        await host.browsers.run({ key, op: "navigate", input: { url }, title: engine.tasks[task]?.title ?? task, projectId: "p-shop", saveTo: join(tmp, "Apps/pomade-crew/pages", task) });
        if (ask) await host.browsers.request({ key, site: new URL(url).host, ...ask, signIn: true });
        const fact = await host.browsers.get(key);
        if (!fact) throw new Error(`no page of ${task}`);
        return fact.handle;
      },
      closesPage: (task) => host.browsers.close(browserKey(GROUP, task)),
      showsHours: async (hours) => {
        clock.hours = hours;
        await host.events.publish(CLOCK_CHANGED, {});
      },
      accountChanged: () => screens.accountChanged(),
      news: (channel = "inf:cards", payload = null) => {
        screens.heard(GROUP, channel, payload);
        if (closedTaskNews([engine.running], GROUP, channel, payload)) workChanged();
      },
    });
  } finally {
    over();
    await relay.close();
    screens.stop();
    files.stop();
    lock.stop();
    // What it is writing now is in the folder that goes.
    await lock.refresh();
    host.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
