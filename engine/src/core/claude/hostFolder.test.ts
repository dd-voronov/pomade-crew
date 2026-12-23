import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  accountDir,
  bridge,
  FOLDER_RECORD,
  fakeClient,
  fakeStore,
} from "../../../tests/helpers/claudeAuthClient";
import { ClaudeAuthBackend, readOwnFolder } from "./claudeAuth";
import { claudeSessionFolders } from "./claudeTranscript";
import { holdsHostClaudeFolder, isHostClaudeFolder, nameHostClaudeFolder } from "./hostFolder";

describe("the Claude Code folder the host names", () => {
  let terminal: string;
  let host: string;
  let vault: string;

  beforeEach(() => {
    terminal = accountDir("host-terminal");
    host = join(dirname(terminal), "Agents", "Crew-agent");
    mkdirSync(join(host, "skills"), { recursive: true });
    writeFileSync(join(host, "CLAUDE.md"), "the crew's instructions");
    writeFileSync(join(host, "skills", "SKILL.md"), "a skill");
    vault = accountDir("host-vault");
    nameHostClaudeFolder(host);
  });
  afterEach(() => nameHostClaudeFolder(undefined));

  const account = () => ({ providerId: CLAUDE_PROVIDER_ID, accountId: "acct_1", dir: vault });
  const recordFolder = (configDir: string) =>
    writeFileSync(join(vault, FOLDER_RECORD), JSON.stringify({ version: 1, configDir }));
  const backendOver = (client: ReturnType<typeof fakeClient>) =>
    new ClaudeAuthBackend({
      run: client.run,
      available: () => true,
      readStore: fakeStore,
      configDir: () => terminal,
    });
  const expectKept = () => {
    expect(readFileSync(join(host, "CLAUDE.md"), "utf8")).toBe("the crew's instructions");
    expect(readFileSync(join(host, "skills", "SKILL.md"), "utf8")).toBe("a skill");
  };

  it("takes a first sign-in in, and makes no folder of its own", async () => {
    const client = fakeClient();
    await backendOver(client).login({ ...account(), type: "oauth", bridge: bridge() });

    expect(
      client.calls.filter((call) => call.args[1] === "login").map((call) => call.configDir),
    ).toEqual([host]);
    expect(readOwnFolder(vault)).toBe(host);
    expect(existsSync(join(dirname(terminal), ".claude-infinitary-1"))).toBe(false);
    expectKept();
  });

  it("stays, with everything in it, when its account signs out", async () => {
    recordFolder(host);
    writeFileSync(join(host, "credential"), "the-login");
    const client = fakeClient();

    expect(await backendOver(client).logout(account())).toEqual({ login: "signed-out" });

    expect(readFileSync(join(host, "credential"), "utf8")).toBe("");
    expectKept();
  });

  it("stays when a sign-in into it fails", async () => {
    const client = fakeClient();
    client.failLogin = true;
    await expect(
      backendOver(client).login({ ...account(), type: "oauth", bridge: bridge() }),
    ).rejects.toThrow();
    expectKept();
  });

  it("stays when a sign-out reaches it by a link named as an account's own folder", async () => {
    const link = join(dirname(terminal), ".claude-infinitary-1");
    symlinkSync(host, link);
    recordFolder(link);
    await backendOver(fakeClient()).logout(account());
    expectKept();
  });

  it("stays when a record names a folder that holds it", async () => {
    const around = join(dirname(terminal), ".claude-infinitary-1");
    const inside = join(around, "Crew-agent");
    mkdirSync(inside, { recursive: true });
    writeFileSync(join(inside, "CLAUDE.md"), "kept");
    nameHostClaudeFolder(inside);
    recordFolder(around);
    await backendOver(fakeClient()).logout(account());
    expect(readFileSync(join(inside, "CLAUDE.md"), "utf8")).toBe("kept");
    expect(holdsHostClaudeFolder(around)).toBe(true);
    expect(isHostClaudeFolder(around)).toBe(false);
  });

  it("is one of the folders sessions are read from", () => {
    expect(claudeSessionFolders(terminal)).toContain(host);
  });
});
