import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";
import { describe, expect, it, vi } from "vitest";
import { accountDir, fakeClient, fakeStore } from "../../../tests/helpers/claudeAuthClient";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { ClaudeAuthBackend } from "../claude/claudeAuth";
import { appPathsFor } from "../paths";
import { AccountVault } from "../pi/accountVault";
import { type AccountLimit, type HostAccount, sharedWithHost } from "./hostAccount";

const quota = () => ({ recordClaudeRateLimit: vi.fn(), noteCutOff: vi.fn() });

describe("an account the host shares among cores", () => {
  it("tells the host what a session here heard, and takes what another heard without telling it back", () => {
    const heard: AccountLimit[] = [];
    let hear: (limit: AccountLimit) => void = () => {};
    const host: HostAccount = {
      heard: (limit) => heard.push(limit),
      attach: (given) => {
        hear = given;
      },
    };
    const own = quota();
    const shared = sharedWithHost(own, host);
    const reading = { status: "rejected", windowId: "five_hour", resetsAt: 9 } as const;
    shared.recordClaudeRateLimit("acct_crew", reading);
    shared.noteCutOff("acct_crew", { class: "signed_out" });
    expect(own.recordClaudeRateLimit).toHaveBeenCalledWith("acct_crew", reading);
    expect(own.noteCutOff).toHaveBeenCalledWith("acct_crew", { class: "signed_out" });
    expect(heard).toEqual([
      { accountId: "acct_crew", reading },
      { accountId: "acct_crew", cutOff: { class: "signed_out" } },
    ]);

    hear({ accountId: "acct_crew", reading: { ...reading, status: "allowed" } });
    hear({ accountId: "acct_crew", cutOff: { class: "no_headroom", resetsAt: 9 } });
    expect(own.recordClaudeRateLimit).toHaveBeenCalledTimes(2);
    expect(own.noteCutOff).toHaveBeenCalledTimes(2);
    expect(heard).toHaveLength(2);
  });

  it("is this core's alone with no host", () => {
    const own = quota();
    expect(sharedWithHost(own, undefined)).toBe(own);
  });

  it("ends what stood on a login once the host replaced it", async () => {
    const paths = appPathsFor(scratchDir("crew-host-account-"));
    const folder = accountDir("host-account");
    writeFileSync(join(folder, "credential"), "first");
    const dir = join(paths.accountsDir, CLAUDE_PROVIDER_ID, "acct_crew");
    mkdirSync(dir, { recursive: true });
    const record = {
      id: "acct_crew",
      providerId: CLAUDE_PROVIDER_ID,
      kind: "subscription_oauth",
      label: "Crew",
      enabled: true,
      createdAt: 1,
    };
    writeFileSync(
      join(paths.accountsDir, "registry.json"),
      JSON.stringify({ version: 1, accounts: [record], pins: {} }),
    );
    const vault = AccountVault.create(paths, {
      backends: [
        new ClaudeAuthBackend({
          run: fakeClient().run,
          available: () => true,
          readStore: fakeStore,
          configDir: () => folder,
        }),
      ],
    });
    await vault.status("acct_crew", { refresh: true });
    vault.noteCutOff("acct_crew", { class: "signed_out" });
    expect(vault.servesSync("acct_crew")).toBe(false);
    const replaced = vi.fn();
    vault.onLoginChange(replaced);

    writeFileSync(join(folder, "credential"), "second");
    await vault.loginReplaced("acct_crew");
    expect(vault.cutOff("acct_crew")).toBeUndefined();
    expect(vault.servesSync("acct_crew")).toBe(true);
    expect(replaced).toHaveBeenCalledWith("acct_crew");

    writeFileSync(join(folder, "credential"), "");
    await vault.loginReplaced("acct_crew");
    expect(vault.connectedSync("acct_crew")).toBe(false);
  });
});
