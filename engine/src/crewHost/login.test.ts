import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountDir, fakeClient, fakeStore } from "../../tests/helpers/claudeAuthClient";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { attributesOnlyKeychain } from "./keychain";
import { openLogin } from "./login";

describe("the login of the crew's folder", () => {
  beforeEach(() => {
    // Opening the login sets these for the process.
    vi.stubEnv("PI_OFFLINE", "1");
    vi.stubEnv("ELECTRON_RUN_AS_NODE", undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    nameHostClaudeFolder(undefined);
  });

  const made = (identity = { email: "nora@example.com", plan: "max" }) => {
    const folder = join(dirname(accountDir("crew-login")), "Agents", "Crew-agent");
    const client = fakeClient({ identity });
    const dataDir = join(scratchDir("crew-login-"), "login");
    const login = openLogin(
      { claudeFolder: folder, dataDir },
      { run: client.run, readStore: fakeStore },
    );
    writeFileSync(join(folder, "CLAUDE.md"), "the crew's instructions");
    return { folder, client, login, dataDir };
  };
  const signIn = (login: ReturnType<typeof openLogin>, links: string[] = []) =>
    login.signIn({
      link: (url) => links.push(url),
      code: new Promise(() => {}),
      signal: new AbortController().signal,
    });

  it("is nobody's until the Owner signs in, and then says who", async () => {
    const { login, client, folder } = made();
    expect(await login.read()).toBeUndefined();
    const links: string[] = [];
    await signIn(login, links);
    expect(links).toEqual(["https://claude.com/cai/oauth/authorize?x=1"]);
    expect(await login.read()).toEqual({ email: "nora@example.com", plan: expect.any(String) });
    expect(new Set(client.calls.map(({ configDir }) => configDir))).toEqual(new Set([folder]));
  });

  it("is replaced by another sign-in over it", async () => {
    const { login, folder } = made();
    await signIn(login);
    const first = readFileSync(join(folder, "credential"), "utf8");
    await signIn(login);
    expect(readFileSync(join(folder, "credential"), "utf8")).not.toBe(first);
  });

  it("goes with a sign-out, and nothing else of the folder does", async () => {
    const { login, folder } = made();
    await signIn(login);
    await login.signOut();
    expect(await login.read()).toBeUndefined();
    expect(readFileSync(join(folder, "CLAUDE.md"), "utf8")).toBe("the crew's instructions");
  });

  it("says why a sign-in did not happen, and leaves the folder", async () => {
    const { login, client, folder } = made();
    client.failLogin = true;
    await expect(signIn(login)).rejects.toThrow("SSO enforced");
    expect(existsSync(join(folder, "CLAUDE.md"))).toBe(true);
  });

  it("is not taken as nobody's when Claude Code gives no answer", async () => {
    const { folder, dataDir } = made();
    const silent = openLogin(
      { claudeFolder: folder, dataDir },
      { run: async () => ({ code: 1, stdout: "", stderr: "" }), readStore: fakeStore },
    );
    await expect(silent.read()).rejects.toThrow("did not say who");
  });
});

describe("this Mac's Keychain, for the engine", () => {
  const FOUND = [
    'keychain: "/Users/me/Library/Keychains/login.keychain-db"',
    '    "acct"<blob>="nora"',
    '    "mdat"<timedate>=0x32303236303130323033303430355A00  "20260102030405Z\\000"',
    '    "svce"<blob>="Claude Code-credentials-0a1b2c3d"',
  ].join("\n");

  it("tells whether a login is there and since when, and never the login", async () => {
    const asked: string[][] = [];
    const keychain = attributesOnlyKeychain(async (args) => {
      asked.push(args);
      return { code: 0, stdout: FOUND };
    });
    const query = { service: "Claude Code-credentials-0a1b2c3d" };
    expect(await keychain.findGenericPassword({ ...query, account: "nora" })).toEqual({
      kind: "found",
      account: "nora",
      modifiedAt: "20260102030405Z",
    });
    expect((await keychain.readGenericPassword(query)).kind).toBe("failed");
    expect(asked).toEqual([
      ["find-generic-password", "-s", "Claude Code-credentials-0a1b2c3d", "-a", "nora"],
    ]);
  });

  it("tells an item that is not there from a Keychain that gave no answer", async () => {
    const at = (code: number) =>
      attributesOnlyKeychain(async () => ({ code, stdout: "" })).findGenericPassword({
        service: "any",
      });
    expect(await at(44)).toEqual({ kind: "absent" });
    expect((await at(36)).kind).toBe("failed");
  });
});
