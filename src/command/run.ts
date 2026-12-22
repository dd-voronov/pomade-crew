// Runs one of Crew's commands (the manifest's `commands`): Pomade's shim runs its entry with Crew's identity,
// and a Pomade terminal adds the tab and project it runs in. It reaches Crew's backend through Pomade.

import { connectSocket } from "pomade-kit/node";
import { POMADE_ENV } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import { APP_ID, APP_VERSION } from "../app.ts";
import { type Answer, type Call, type CommandDeps, Unreachable } from "./line.ts";

/** How long Pomade has to answer the hello, and the backend a call. */
const CONNECT_MS = 3000;
const CALL_MS = 10_000;

let close = (): void => {};

async function connect(): Promise<Call> {
  const result = await connectSocket({ role: "command", timeoutMs: CONNECT_MS }).catch((error: unknown) => {
    throw new Unreachable(error instanceof Error ? error.message : String(error));
  });
  if (result.status === "not-running") throw new Unreachable("Pomade is not open");
  if (result.status === "rejected") throw new Unreachable(`Pomade refused the connection (${result.reason})`);
  const { host } = result;
  close = () => host.close();
  return (method, params, { timeoutMs, unanswered } = { timeoutMs: CALL_MS, unanswered: "its background part did not answer" }) =>
    host.apps.call(APP_ID, method, params, { timeoutMs }).catch((error: unknown) => {
      if (error instanceof HostError && (error.code === "app-absent" || error.code === "app-not-responding")) {
        throw new Unreachable(error.code === "app-absent" ? "its background part is not running" : unanswered);
      }
      throw error;
    });
}

/** Answers this process's command line and prints it. */
export async function runCommand(answer: (argv: string[], deps: CommandDeps) => Promise<Answer>): Promise<void> {
  const tabId = process.env[POMADE_ENV.tabId];
  const projectId = process.env[POMADE_ENV.projectId];
  const { exitCode, stdout } = await answer(process.argv.slice(2), {
    caller: tabId && projectId ? { tabId, projectId } : undefined,
    cwd: process.cwd(),
    version: APP_VERSION,
    connect,
  });
  process.exitCode = exitCode;
  process.stdout.write(stdout);
  close();
}
