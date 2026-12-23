import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLAUDE_FOLDER_FILE, ClaudeAuthBackend, parseStatus } from "@core/claude/claudeAuth";
import {
  CLAUDE_AUTH_STATUS_ARGS,
  checkClaudeClient,
  type ClaudeClientCheck,
  claudeClientIssueText,
  type RunClaude,
  runClaude,
} from "@core/claude/claudeCli";
import type { readClaudeStore } from "@core/claude/claudeQuota";
import { runExclusiveStoreTask } from "@core/claude/claudeStoreLease";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";
import type { EngineLogin } from "../../../src/engine/contract";
import { ACCOUNT } from "./firstStart";
import { crewKeychain } from "./keychain";
import { readyProcess } from "./process";

/** What a test puts in the place of Claude Code. */
export type LoginStandIns = {
  run: RunClaude;
  readStore: typeof readClaudeStore;
  client?: () => Promise<ClaudeClientCheck>;
};

/**
 * The one login of the crew's folder, apart from any group's engine: there
 * may be none yet. Claude Code signs in and out by its own commands, and
 * says itself who is signed in.
 */
export function openLogin(
  { claudeFolder, dataDir }: { claudeFolder: string; dataDir: string },
  standIns?: LoginStandIns,
): EngineLogin {
  readyProcess(claudeFolder);
  mkdirSync(claudeFolder, { recursive: true });
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const record = { version: 1, configDir: claudeFolder };
  writeFileSync(join(dataDir, CLAUDE_FOLDER_FILE), `${JSON.stringify(record)}\n`, { mode: 0o600 });
  const account = { providerId: CLAUDE_PROVIDER_ID, accountId: ACCOUNT, dir: dataDir };
  const run = standIns?.run ?? runClaude;
  const backend = new ClaudeAuthBackend({
    // No browser is opened from here: the Owner's own opens the link a screen shows.
    pasteCode: true,
    // A person's own settings name access for their Claude Code, not for the crew's.
    access: async () => ({}),
    ...(standIns
      ? {
          run,
          readStore: standIns.readStore,
          available: () => true,
          ...(standIns.client ? { client: standIns.client } : {}),
        }
      : { keychain: crewKeychain() }),
  });
  const client = standIns ? (standIns.client ?? (async () => undefined)) : () => checkClaudeClient();
  return {
    read: () =>
      runExclusiveStoreTask(claudeFolder, async () => {
        const check = await client();
        const issue = check && claudeClientIssueText(check);
        if (issue) throw new Error(issue);
        const { stdout } = await run([...CLAUDE_AUTH_STATUS_ARGS], claudeFolder);
        try {
          JSON.parse(stdout);
        } catch {
          throw new Error("Claude Code did not say who is signed in.");
        }
        const { connected, identity } = parseStatus(stdout);
        if (!connected) return undefined;
        return {
          ...(identity?.label ? { email: identity.label } : {}),
          ...(identity?.organization ? { organization: identity.organization } : {}),
          ...(identity?.plan ? { plan: identity.plan } : {}),
        };
      }),
    signIn: ({ link, code, signal }) =>
      backend.login({
        ...account,
        type: "oauth",
        again: true,
        bridge: {
          signal,
          prompt: () => code,
          notify: (notice) => {
            if (notice.url !== undefined) link(notice.url);
          },
          openExternal: async () => {},
        },
      }),
    signOut: async () => {
      const outcome = await backend.logout(account);
      if (outcome?.login === "not-signed-out")
        throw new Error("Claude Code did not sign out. Try again.");
    },
  };
}
