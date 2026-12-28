// What Crew's screens get from the engines of the round trip: the backend's own answers, with nobody of Pomade there.

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { APP_ID } from "../../../src/app.ts";
import type { Engines } from "../../../src/backend/engine/engines.ts";
import { crewScreens } from "../../../src/backend/engine/screens.ts";
import { sessionFiles } from "../../../src/backend/engine/sessionFiles.ts";
import { terminalsCrew } from "../../../src/backend/engine/terminalsCrew.ts";
import { mateStates } from "../../../src/backend/mates/mateState.ts";
import { gitOf } from "../../../src/backend/git.ts";
import { home, say, workspace } from "./place.ts";

export function screensOf(engines: Pick<Engines, "running">): { ask: <T>(method: string, params: object) => Promise<T>; stop: () => void } {
  const state = join(home, "app-state", APP_ID);
  mkdirSync(state, { recursive: true });
  const signedIn = { login: { status: "signed-in", email: "user@example.com" }, signingIn: null, signInAgain: false, limits: [], problem: null, crewmates: 0 } as const;
  const { handlers, stop } = crewScreens({
    workspace,
    state,
    git: gitOf(),
    host: () => undefined,
    running: engines.running,
    terminals: terminalsCrew({ workspace, mates: mateStates(state, say) }),
    endedAt: () => 0,
    files: sessionFiles(),
    account: { read: () => Promise.resolve({ ...signedIn, limits: [] }), tryAgain: () => {} },
    say,
  });
  return {
    ask: async <T>(method: string, params: object): Promise<T> => {
      const handler = handlers[method];
      if (!handler) throw new Error(`${method} is not served`);
      return (await handler(params as never, { from: APP_ID } as never)) as T;
    },
    stop,
  };
}
