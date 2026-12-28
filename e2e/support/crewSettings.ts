// Crew's settings while the crew works in its own sessions: the real tab against the backend's own handlers, on a
// stand-in for Claude Code's sign-in. No engine and no Claude Code runs.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { FrameLocator, Page } from "@playwright/test";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import type { JsonValue } from "pomade-kit/protocol";
import { connect } from "pomade-kit/sdk";

import manifest from "../../app/manifest.json" with { type: "json" };
import { closedToOthers } from "../../src/backend/closedToOthers";
import { type CrewAccount, crewAccount } from "../../src/backend/engine/account";
import { awakeSetting, generalSetting } from "../../src/backend/engine/fileSwitch";
import { limitSettings } from "../../src/backend/engine/limits";
import { crewRunbooks } from "../../src/backend/engine/runbooks";
import { ACCOUNT_CHANGED, ENGINE_METHODS } from "../../src/engine/api";
import type { Sessions } from "../../src/engine/api";
import { SWITCH_METHODS, type SwitchAnswer, type SwitchLook } from "../../src/engine/switchApi";
import type { EngineSignedIn } from "../../src/engine/contract";
import { LEFT_OUT } from "../../src/engine/leftOut";
import { GENERAL_INSTRUCTIONS, KEEP_AWAKE } from "../../src/engine/fileSwitch";
import { LIMIT_METHODS, LIMITS_CHANGED } from "../../src/engine/limits";
import { RUNBOOKS_CHANGED } from "../../src/engine/runbooks";
import { RUNBOOK_CATALOG } from "../../src/process/runbooks/catalog";
import { AGENTS_APP, LIMITS_LIST, type ProjectRoster, ROSTER_OPTIONS } from "../../src/tasks/projectRoster";
import { stageClock } from "./clock";
import { APP_PORT } from "./ports";
import { projectRoster } from "./window";

const BUILT_IN = fileURLToPath(new URL("../../engine/resources/runbooks", import.meta.url));

export const NORA: EngineSignedIn = { email: "nora@example.com", plan: "Max" };
export const SIGN_IN_PAGE = "https://claude.example/sign-in";
/** The one code the stand-in takes; it is slow over any. */
export const GOOD_CODE = "good-code";
export const REFUSAL = "OAuth error: Invalid code.";

type OwnListed = { id: string; name: string; description: string; source: "personal"; path?: string; error?: string };

export type CrewSettings = {
  fake: FakeHost;
  /** The backend's own, on this Mac's disk. */
  workspace: string;
  settings: FrameLocator;
  account: CrewAccount;
  /** What a group's engine does with the switches, and the Owner's own runbooks it finds; `runs` is false until one started. */
  engine: { runs: boolean; own: OwnListed[]; set: (id: string, on: boolean) => void };
  /** The way that is on, what a switch would do, and the ends of Crew's background part it was asked for. */
  way: { look: SwitchLook; pressed: Sessions[]; /** What a press answers instead of a switch. */ refuses: SwitchLook | undefined; /** Crew's background part starts on the other way, which a page hears. */ starts: (look: SwitchLook) => Promise<void> };
  /** What Claude Code is like; `crewmates` are in mid-turn. */
  claude: { who: EngineSignedIn | undefined; silent: boolean; stuck: boolean; crewmates: number };
  /** How long the next changes of a limit take to be saved, in milliseconds, each in its turn; one that is not listed is saved at once. */
  limitsTake: number[];
  /** Lets the stand-in go on: the link comes, or the code is looked at. */
  goOn: () => void;
};

export type CrewSettingsOptions = { who?: EngineSignedIn; roster?: ProjectRoster | "absent"; state?: Record<string, JsonValue>; look?: Partial<SwitchLook> };

export async function withCrewSettings(page: Page, use: (window: CrewSettings) => Promise<void>, { who, roster = projectRoster({ haiku: 62, sonnet: 62, opus: 62, fable: 38 }), state = {}, look }: CrewSettingsOptions = {}): Promise<void> {
  const claude: CrewSettings["claude"] = { who, silent: false, stuck: false, crewmates: 0 };
  let goOn = (): void => {};
  const step = (): Promise<void> => new Promise((resolve) => (goOn = resolve));
  const workspace = await mkdtemp(join(tmpdir(), "crew-settings-"));
  const fake = createFakeHost({
    manifest,
    // Pomade finds what the backend wrote; the stand-in has files of its own.
    files: { "Agents/Crew-agent/runbooks/.keep": "", "Apps/pomade-crew/engine/.pomade/runbooks/testing/Testing rules.md": "" },
    projects: [{ id: "quizlab", name: "QuizLab", root: "Projects/quizlab" }],
    activeProject: "quizlab",
    state,
    apps: roster === "absent" ? {} : { [AGENTS_APP]: { [ROSTER_OPTIONS]: () => roster as unknown as JsonValue, [LIMITS_LIST]: () => ({ accounts: [{ provider: "claude", email: NORA.email ?? "", agents: ["claude", "claude-coder"] }] }) } },
  });
  const connected = await connect({ transport: fake.createTransport({ surface: "backend" }) });
  if (connected.status !== "connected") throw new Error(connected.status);
  const { host } = connected;
  const account = crewAccount({
    open: () =>
      Promise.resolve({
        read: () => (claude.silent ? Promise.reject(new Error("Claude Code did not say who is signed in.")) : Promise.resolve(claude.who)),
        signIn: async ({ link, code, signal }) => {
          const ended = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
          ended.catch(() => undefined);
          await Promise.race([step(), ended]);
          link(SIGN_IN_PAGE);
          const given = await Promise.race([code, ended]);
          await Promise.race([step(), ended]);
          if (given !== GOOD_CODE) throw new Error(REFUSAL);
          claude.who = NORA;
        },
        signOut: () => {
          if (claude.stuck) return Promise.reject(new Error("Claude Code did not sign out. Try again."));
          claude.who = undefined;
          return Promise.resolve();
        },
      }),
    changed: () => void host.events.publish(ACCOUNT_CHANGED, {}),
    loginReplaced: () => undefined,
    crewmates: () => claude.crewmates,
  });
  const engine: CrewSettings["engine"] = { runs: true, own: [], set: (id, on) => switches.save({ ...switches.states(), [id]: on }) };
  const runbooks = crewRunbooks({
    workspace,
    ownFolder: "Agents/Crew-agent/runbooks",
    builtIn: BUILT_IN,
    changed: () => void host.events.publish(RUNBOOKS_CHANGED, {}),
    say: (words) => console.error(words),
    ask: (request, args) => {
      if (!engine.runs) return undefined;
      if (request === "inf:settings:runbooks:set") engine.set(args[0] as string, args[1] as boolean);
      const states = switches.states();
      const builtIn = RUNBOOK_CATALOG.filter(({ id }) => !LEFT_OUT.runbooks.includes(id)).map(({ id, name, description, state }) => ({ id, name, description, source: "builtin", enabled: states[id] ?? state !== "off" }));
      return Promise.resolve([...builtIn, ...engine.own.map((own) => ({ ...own, enabled: own.error === undefined && (states[own.id] ?? true) }))]);
    },
  });
  const switches = runbooks.forEngine();
  const awake = awakeSetting({ workspace, changed: () => void host.events.publish(KEEP_AWAKE.changed, {}), say: () => undefined });
  const general = generalSetting({ workspace, changed: () => void host.events.publish(GENERAL_INSTRUCTIONS.changed, {}), say: () => undefined });
  const limits = limitSettings({ workspace, changed: () => void host.events.publish(LIMITS_CHANGED, {}), say: () => undefined });
  const limitsTake: number[] = [];
  const setLimit = async (params: JsonValue): Promise<JsonValue> => {
    const ms = limitsTake.shift();
    if (ms !== undefined) await new Promise((resolve) => setTimeout(resolve, ms));
    return limits.handlers[LIMIT_METHODS.set]!(params);
  };
  const way: CrewSettings["way"] = {
    look: { sessions: "own", holders: [], mates: [], stays: [], waits: { tasks: 0, cards: 0 }, ...look },
    pressed: [],
    refuses: undefined,
    async starts(next) {
      way.look = next;
      await serve();
      fake.emitEvent("app.backend", { app: manifest.id, state: "started" });
    },
  };
  const asJson = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;
  const switching = {
    [SWITCH_METHODS.look]: () => asJson(way.look),
    [SWITCH_METHODS.go]: (params: JsonValue) => {
      way.pressed.push((params as { to: Sessions }).to);
      return asJson((way.refuses ? { status: "refused", look: way.refuses } : { status: "switching" }) satisfies SwitchAnswer);
    },
  };
  const serve = (): Promise<unknown> =>
    host.api.serve(closedToOthers({ ...(way.look.sessions === "own" ? { [ENGINE_METHODS.state]: () => ({ engines: [] }), ...account.handlers, ...general.handlers, ...awake.handlers, ...limits.handlers, [LIMIT_METHODS.set]: setLimit, ...runbooks.handlers } : {}), "cards.list": () => ({ count: 0, cards: [] }), ...stageClock().handlers, ...switching }, []));
  await serve();
  const { tabId } = fake.openAppTab({ route: "settings" });
  const relay = await serveFrameRelay(fake, { app: `http://localhost:${APP_PORT}/` });
  try {
    await page.goto(relay.url);
    await use({ fake, workspace, settings: page.frameLocator(`[data-testid="tab-frame-${tabId}"]`), account, engine, way, claude, limitsTake, goOn: () => goOn() });
  } finally {
    await relay.close();
    host.close();
    await rm(workspace, { recursive: true, force: true });
  }
}
