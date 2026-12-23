import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLAUDE_FOLDER_FILE } from "@core/claude/claudeAuth";
import { openCheckedDatabase } from "@core/storage/db";
import { SettingsStore } from "@core/storage/settingsStore";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";

/** The one account of every core, by the same id in each. */
export const ACCOUNT = "acct_crew";
const OWNER_ONLY = { mode: 0o600 } as const;

/**
 * What a new data folder is given before its core first opens it: the one
 * account, whose folder is the host's, signed in or not, and the switch that
 * keeps the core from making a workspace of panels.
 */
export function firstStart(dataDir: string, claudeFolder: string): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const accounts = join(dataDir, "accounts");
  const account = join(accounts, CLAUDE_PROVIDER_ID, ACCOUNT);
  mkdirSync(account, { recursive: true, mode: 0o700 });
  // Each start: the workspace may have moved since the last.
  writeFileSync(
    join(account, CLAUDE_FOLDER_FILE),
    `${JSON.stringify({ version: 1, configDir: claudeFolder })}\n`,
    OWNER_ONLY,
  );
  const registry = join(accounts, "registry.json");
  if (!existsSync(registry)) {
    const record = {
      id: ACCOUNT,
      providerId: CLAUDE_PROVIDER_ID,
      kind: "subscription_oauth",
      label: "Crew",
      enabled: true,
      createdAt: Date.now(),
    };
    writeFileSync(registry, JSON.stringify({ version: 1, accounts: [record], pins: {} }), OWNER_ONLY);
  }
  if (!existsSync(join(dataDir, "firstmate.db"))) {
    const db = openCheckedDatabase(dataDir);
    try {
      new SettingsStore(db).setPersonalPanels({ enabled: false, offReason: "captain" });
    } finally {
      db.close();
    }
  }
}
