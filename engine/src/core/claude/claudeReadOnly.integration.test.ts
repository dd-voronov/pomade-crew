import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { writeMockClaudeClient } from "../../../tests/e2e/mockClaudeClient";
import {
  answerText,
  beginAnthropicStream,
  finishAnthropicStream,
  type StubApi,
  startStubApi,
  writeAnthropicToolUse,
} from "../../../tests/helpers/anthropicDialect";
import { crewmateToolDelegate } from "../../../tests/helpers/crewmateToolDelegate";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { crewmateSessionSpec } from "../orchestrator/crewSession";
import { appPathsFor } from "../paths";
import { LOCAL_MACHINE_ID } from "../session/session";
import { SessionRecordStore } from "../storage/sessionRecordStore";
import { nameReadOnlyFolders } from "../workspace/readOnlyFolders";
import { resolveClaudeExecutable } from "./claudeCli";
import { CLAUDE_MODEL_PROVIDER } from "./claudeQueryCore";
import { resetStoreLeasesForTest } from "./claudeStoreLease";
import { createClaudeSessionFactory } from "./session";

vi.setConfig({ testTimeout: 30_000 });

/**
 * A crewmate's session on the client the product would run, against the
 * scripted API: what it writes in a locked folder is refused in its file
 * tools, and its commands run under the profile the host names. The tests
 * run in a sandbox themselves, and macOS sets none inside another, so a
 * command under a profile does not start here at all; that it starts and is
 * held back is Crew's own test of the lock.
 */
let api: StubApi;
const stores: SessionRecordStore[] = [];

beforeAll(async () => {
  api = await startStubApi(() => true);
});
afterAll(async () => {
  await api.close();
});
afterEach(async () => {
  nameReadOnlyFolders(undefined);
  resetStoreLeasesForTest();
  await Promise.all(stores.splice(0).map((store) => store.flushed()));
});

/** Runs the calls one after another in one crewmate's turn, and gives what each was answered. */
async function answersTo(cwd: string, calls: { name: string; args: unknown }[]): Promise<string[]> {
  const home = scratchDir("crew-claude-read-only-home-");
  const client = resolveClaudeExecutable();
  const stub = writeMockClaudeClient(home, {
    turns: { baseUrl: api.url, maxRetries: 0, ...(client ? { client } : {}) },
  });
  let step = 0;
  const from = api.requests.length;
  api.answer((request, res) => {
    const serves = (request.body.tools ?? []).some(({ name }) => name === "Bash");
    const call = serves ? calls[step++] : undefined;
    if (!call) return answerText(request, res, "Done.");
    beginAnthropicStream(res, 42, request.n);
    writeAnthropicToolUse(res, 0, { id: `toolu_lock_${step}`, ...call });
    finishAnthropicStream(res, "tool_use", 9);
  });
  const factory = createClaudeSessionFactory({
    configDir: join(home, ".claude"),
    env: () => ({ PATH: process.env.PATH ?? "", HOME: home, INFINITARY_CLAUDE_CLI: stub }),
    clock: { now: () => Date.now(), register: () => () => {} },
    log: () => {},
    records: (dir) => {
      const store = new SessionRecordStore(dir);
      stores.push(store);
      return store;
    },
  });
  const session = await factory.open(
    crewmateSessionSpec(
      appPathsFor(scratchDir("crew-claude-read-only-app-")),
      {
        ...crewmateToolDelegate(),
        machineId: LOCAL_MACHINE_ID,
        cwd,
        model: { provider: CLAUDE_MODEL_PROVIDER, id: "claude-haiku-4-5" },
      },
      { backend: "claude", accountId: "acct_claude_read_only" },
    ),
  );
  await session.prompt("Write the rule.");
  session.dispose();
  await session.closed();
  const said = JSON.stringify(api.requests.slice(from).at(-1)?.body.messages ?? []);
  const results = JSON.parse(said) as { content: unknown }[];
  return results
    .flatMap(({ content }) => (Array.isArray(content) ? content : []))
    .filter((part: { type?: string }) => part.type === "tool_result")
    .map((part: unknown) => JSON.stringify(part));
}

it("holds a crewmate's file tools and shell to the lock, and leaves its own folder alone", async () => {
  const root = realpathSync(scratchDir("crew-claude-read-only-"));
  const [notes, work, profile] = [join(root, "notes"), join(root, "work"), join(root, "lock.sb")];
  for (const folder of [notes, work]) mkdirSync(folder);
  writeFileSync(join(notes, "rules.md"), "One rule\n");
  writeFileSync(profile, `(version 1)(allow default)(deny file-write* (subpath "${notes}"))`);
  nameReadOnlyFolders({
    lockOf: (path) => (path.startsWith(`${notes}/`) ? notes : undefined),
    shellLock: () => profile,
    shellPrograms: resolve("resources/axi-bin"),
  });
  const [refused, wrote, ran] = await answersTo(work, [
    { name: "Write", args: { file_path: join(notes, "new.md"), content: "x" } },
    { name: "Write", args: { file_path: join(work, "own.md"), content: "mine" } },
    {
      name: "Bash",
      args: { command: `echo more >> ${notes}/rules.md`, description: "Add a rule" },
    },
  ]);
  expect(refused).toContain("is read-only for the crew");
  expect(wrote).not.toContain("is read-only for the crew");
  expect(readFileSync(join(work, "own.md"), "utf8")).toBe("mine");
  if (process.platform === "darwin") expect(ran).toMatch(/sandbox|not permitted/i);
  expect(readFileSync(join(notes, "rules.md"), "utf8")).toBe("One rule\n");
});
