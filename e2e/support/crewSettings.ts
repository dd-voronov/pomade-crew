// Crew's settings while the crew works in its own sessions: the real tab against the backend's own handlers, on a
// stand-in for Claude Code's sign-in. No engine and no Claude Code runs.

import type { FrameLocator, Page } from "@playwright/test";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import type { JsonValue } from "pomade-kit/protocol";
import { connect } from "pomade-kit/sdk";

import manifest from "../../app/manifest.json" with { type: "json" };
import { closedToOthers } from "../../src/backend/closedToOthers";
import { type CrewAccount, crewAccount } from "../../src/backend/engine/account";
import { ACCOUNT_CHANGED, ENGINE_METHODS } from "../../src/engine/api";
import type { EngineSignedIn } from "../../src/engine/contract";
import { AGENTS_APP, LIMITS_LIST, type ProjectRoster, ROSTER_OPTIONS } from "../../src/tasks/projectRoster";
import { APP_PORT } from "./ports";
import { projectRoster } from "./window";

export const NORA: EngineSignedIn = { email: "nora@example.com", plan: "Max" };
export const SIGN_IN_PAGE = "https://claude.example/sign-in";
/** The one code the stand-in takes; it is slow over any. */
export const GOOD_CODE = "good-code";
export const REFUSAL = "OAuth error: Invalid code.";

export type CrewSettings = {
  fake: FakeHost;
  settings: FrameLocator;
  account: CrewAccount;
  /** What Claude Code is like; `crewmates` are in mid-turn. */
  claude: { who: EngineSignedIn | undefined; silent: boolean; stuck: boolean; crewmates: number };
  /** Lets the stand-in go on: the link comes, or the code is looked at. */
  goOn: () => void;
};

export type CrewSettingsOptions = { who?: EngineSignedIn; roster?: ProjectRoster | "absent"; state?: Record<string, JsonValue> };

export async function withCrewSettings(page: Page, use: (window: CrewSettings) => Promise<void>, { who, roster = projectRoster({ haiku: 62, sonnet: 62, opus: 62, fable: 38 }), state = {} }: CrewSettingsOptions = {}): Promise<void> {
  const claude: CrewSettings["claude"] = { who, silent: false, stuck: false, crewmates: 0 };
  let goOn = (): void => {};
  const step = (): Promise<void> => new Promise((resolve) => (goOn = resolve));
  const fake = createFakeHost({
    manifest,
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
  await host.api.serve(closedToOthers({ [ENGINE_METHODS.state]: () => ({ engines: [] }), "cards.list": () => ({ count: 0, cards: [] }), ...account.handlers }, []));
  const { tabId } = fake.openAppTab({ route: "settings" });
  const relay = await serveFrameRelay(fake, { app: `http://localhost:${APP_PORT}/` });
  try {
    await page.goto(relay.url);
    await use({ fake, settings: page.frameLocator(`[data-testid="tab-frame-${tabId}"]`), account, claude, goOn: () => goOn() });
  } finally {
    await relay.close();
    host.close();
  }
}
