import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import { type AccountState, ENGINE_METHODS } from "../../engine/api.ts";
import type { EngineLimit, EngineLogin, EngineSignedIn } from "../../engine/contract.ts";
import { crewAccount } from "./account.ts";

const NORA: EngineSignedIn = { email: "nora@example.com", plan: "Max" };
const LINK = "https://claude.example/sign-in";

/** Claude Code's login as a stand-in: it takes the code "good" and no other. */
function world(signedIn?: EngineSignedIn) {
  const at = { who: signedIn, silent: false, stuck: false, now: 1000, reads: 0 };
  const login: EngineLogin = {
    read: () => {
      at.reads += 1;
      return at.silent ? Promise.reject(new Error("Claude Code did not answer.")) : Promise.resolve(at.who);
    },
    signIn: async ({ link, code, signal }) => {
      link(LINK);
      const given = await Promise.race([code, new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))))]);
      if (given !== "good") throw new Error("Claude Code did not take the code.");
      at.who = NORA;
    },
    signOut: () => {
      if (at.stuck) return Promise.reject(new Error("Claude Code did not sign out."));
      at.who = undefined;
      return Promise.resolve();
    },
  };
  const open = vi.fn(() => Promise.resolve(login));
  const changed = vi.fn();
  const loginReplaced = vi.fn();
  const account = crewAccount({ open, changed, loginReplaced, crewmates: () => 2, now: () => at.now });
  const ask = async (method: string, params: JsonValue = null): Promise<AccountState> => (await account.handlers[method]?.(params, { from: "pomade-crew" })) as unknown as AccountState;
  return { at, open, changed, loginReplaced, account, ask };
}

const limit = (fields: Partial<EngineLimit> = {}): EngineLimit => ({ kind: "reading", about: "five_hour", refused: false, whole: {}, ...fields });

describe("the crew's one account", () => {
  it("says who is signed in, and asks Claude Code once", async () => {
    const { at, account, ask, open } = world(NORA);
    expect(open).not.toHaveBeenCalled();
    expect(await ask(ENGINE_METHODS.account)).toEqual({ login: { status: "signed-in", ...NORA }, signingIn: null, signInAgain: false, limits: [], crewmates: 2, problem: null });
    expect(await account.email()).toBe("nora@example.com");
    expect(at.reads).toBe(1);
    expect(await world().ask(ENGINE_METHODS.account)).toMatchObject({ login: { status: "signed-out" } });
  });

  it("does not take a silent Claude Code for a sign-out, and asks again", async () => {
    const { at, ask } = world(NORA);
    at.silent = true;
    expect(await ask(ENGINE_METHODS.account)).toMatchObject({ login: { status: "unknown" }, problem: "Claude Code did not answer." });
    at.silent = false;
    expect(await ask(ENGINE_METHODS.account)).toMatchObject({ login: { status: "signed-in" }, problem: null });
  });

  it("is signed in to by a link and a code, and every engine learns of it", async () => {
    const { ask, loginReplaced, changed } = world();
    const signingIn = ask(ENGINE_METHODS.signIn);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(await ask(ENGINE_METHODS.account)).toMatchObject({ signingIn: { link: null } });
    expect(await signingIn).toMatchObject({ signingIn: { link: LINK, codeSent: false } });
    // A second screen joins the sign-in there is, and reading waits for nothing.
    expect(await ask(ENGINE_METHODS.signIn)).toMatchObject({ signingIn: { link: LINK } });
    expect(await ask(ENGINE_METHODS.account)).toMatchObject({ signingIn: { link: LINK } });
    expect(loginReplaced).not.toHaveBeenCalled();
    changed.mockClear();
    expect(await ask(ENGINE_METHODS.code, { code: " good " })).toMatchObject({ signingIn: { codeSent: true } });
    await vi.waitFor(() => expect(loginReplaced).toHaveBeenCalledTimes(1));
    expect(changed).toHaveBeenCalled();
    expect(await ask(ENGINE_METHODS.account)).toMatchObject({ login: { status: "signed-in", email: "nora@example.com" }, signingIn: null });
  });

  it("tells why a sign-in failed, and nothing of one the Owner gave up", async () => {
    const { ask, loginReplaced } = world();
    await ask(ENGINE_METHODS.signIn);
    await ask(ENGINE_METHODS.code, { code: "bad" });
    await vi.waitFor(async () => expect(await ask(ENGINE_METHODS.account)).toMatchObject({ signingIn: null, problem: "Claude Code did not take the code." }));
    expect(await ask(ENGINE_METHODS.cancel)).toMatchObject({ problem: null });
    await ask(ENGINE_METHODS.signIn);
    expect(await ask(ENGINE_METHODS.cancel)).toMatchObject({ login: { status: "signed-out" }, signingIn: null, problem: null });
    expect(loginReplaced).not.toHaveBeenCalled();
  });

  it("refuses a code nobody waits for, and an empty one", async () => {
    const { ask } = world();
    await expect(ask(ENGINE_METHODS.code, { code: "good" })).rejects.toThrow(HostError);
    await ask(ENGINE_METHODS.signIn);
    await expect(ask(ENGINE_METHODS.code, { code: " " })).rejects.toThrow("Give the `code`");
  });

  it("is signed out of, and stays when Claude Code did not do it", async () => {
    const { at, ask, loginReplaced } = world(NORA);
    at.stuck = true;
    await ask(ENGINE_METHODS.account);
    expect(await ask(ENGINE_METHODS.signOut)).toMatchObject({ login: { status: "signed-in" }, problem: "Claude Code did not sign out." });
    expect(loginReplaced).not.toHaveBeenCalled();
    at.stuck = false;
    expect(await ask(ENGINE_METHODS.signOut)).toMatchObject({ login: { status: "signed-out" }, problem: null });
    expect(loginReplaced).toHaveBeenCalledTimes(1);
  });

  it("holds each limit once, until its reset or another login", async () => {
    const { at, account, ask, changed } = world(NORA);
    await ask(ENGINE_METHODS.account);
    changed.mockClear();
    account.heard(limit({ used: 0.8, resetsAt: 5000 }));
    account.heard(limit({ used: 0.8, resetsAt: 5000 }));
    account.heard(limit({ used: 1, refused: true, resetsAt: 5000 }));
    expect(changed).toHaveBeenCalledTimes(2);
    account.heard(limit({ kind: "cut-off", about: "signed_out", refused: true }));
    const { limits, signInAgain } = await ask(ENGINE_METHODS.account);
    expect(limits).toEqual([
      { kind: "reading", about: "five_hour", refused: true, resetsAt: 5000, used: 1 },
      { kind: "cut-off", about: "signed_out", refused: true },
    ]);
    expect(signInAgain).toBe(true);
    at.now = 5000;
    expect(account.standing().map(({ about }) => about)).toEqual(["signed_out"]);
    await ask(ENGINE_METHODS.signIn);
    await ask(ENGINE_METHODS.code, { code: "good" });
    await vi.waitFor(async () => expect(await ask(ENGINE_METHODS.account)).toMatchObject({ signingIn: null, signInAgain: false, limits: [] }));
  });
});
