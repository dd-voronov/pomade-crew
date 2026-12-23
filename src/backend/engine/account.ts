// The one account of the crew: who is signed in to `Agents/Crew-agent`, a sign-in a screen leads the Owner through, and
// the limits every group's sessions were told of. Claude Code itself signs in and out and keeps the login. The e-mail
// stays in memory: it goes into no file, no log and no event.

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import { type AccountCodeParams, type AccountState, ENGINE_METHODS } from "../../engine/api.ts";
import type { EngineLimit, EngineLogin, EngineSignedIn } from "../../engine/contract.ts";

export type CrewAccountOptions = {
  /** Opens the login; loads the engine's code, so it is asked at the first need. */
  open: () => Promise<EngineLogin>;
  /** The state is another one. */
  changed: () => void;
  /** Another login is in the folder, or none. */
  loginReplaced: () => void;
  /** How many crewmates are in mid-turn. */
  crewmates?: () => number;
  now?: () => number;
};

export type CrewAccount = {
  handlers: Record<string, ApiHandler>;
  /** Whose login it is; undefined while nobody is signed in, or when it cannot be told. */
  email: () => Promise<string | undefined>;
  /** A session of one group was told of a limit. */
  heard: (limit: EngineLimit) => void;
  /** What stands now, for an engine that starts. */
  standing: () => EngineLimit[];
  /** What `account.read` answers. */
  state: () => Promise<AccountState>;
  /** Forgets the limits, here and in every engine: the crew tries again, and is told anew of one that still stands. */
  tryAgain: () => void;
  /** Ends a sign-in under way. */
  stop: () => void;
};

type SignIn = { link: string | null; codeSent: boolean; giveCode: (code: string) => void; end: AbortController; linked: Promise<void>; done: Promise<void> };

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const asJson = (state: AccountState): JsonValue => state as unknown as JsonValue;

export function crewAccount({ open, changed, loginReplaced, crewmates = () => 0, now = Date.now }: CrewAccountOptions): CrewAccount {
  let opened: Promise<EngineLogin> | undefined;
  /** null: nobody is signed in. Undefined: not known. */
  let who: EngineSignedIn | null | undefined;
  let reading: Promise<void> | undefined;
  let signIn: SignIn | undefined;
  /** Of the last sign-in or sign-out, and of the last question who is signed in. */
  let problem: string | null = null;
  let unread: string | null = null;
  const limits = new Map<string, EngineLimit>();

  const login = (): Promise<EngineLogin> =>
    (opened ??= open().catch((error: unknown) => {
      opened = undefined;
      throw error;
    }));

  const standing = (): EngineLimit[] => {
    for (const [key, { resetsAt }] of limits) if (resetsAt !== undefined && resetsAt <= now()) limits.delete(key);
    return [...limits.values()];
  };

  const state = (): AccountState => {
    const all = standing();
    return {
      login: who ? { status: "signed-in", ...who } : { status: who === null ? "signed-out" : "unknown" },
      signingIn: signIn ? { link: signIn.link, codeSent: signIn.codeSent } : null,
      signInAgain: Boolean(who) && all.some(({ kind, about }) => kind === "cut-off" && about === "signed_out"),
      limits: all.map(({ kind, about, refused, resetsAt, used }) => ({ kind, about, refused, ...(resetsAt === undefined ? {} : { resetsAt }), ...(used === undefined ? {} : { used }) })),
      crewmates: crewmates(),
      problem: problem ?? unread,
    };
  };

  /** Asks Claude Code who is signed in. One question at a time. */
  const read = (): Promise<void> =>
    (reading ??= (async () => {
      const before = JSON.stringify(who);
      try {
        who = (await (await login()).read()) ?? null;
        unread = null;
      } catch (error) {
        who = undefined;
        unread = reasonOf(error);
      }
      if (JSON.stringify(who) !== before) changed();
    })().finally(() => (reading = undefined)));

  /** The folder holds another login now, or none. */
  const replaced = async (): Promise<void> => {
    limits.clear();
    problem = null;
    await reading;
    await read();
    loginReplaced();
    changed();
  };

  const begin = (): SignIn => {
    let giveCode: (code: string) => void = () => {};
    let linked = (): void => {};
    const code = new Promise<string>((resolve) => (giveCode = resolve));
    const end = new AbortController();
    const flow: SignIn = { link: null, codeSent: false, giveCode, end, linked: new Promise((resolve) => (linked = resolve)), done: Promise.resolve() };
    const run = async (): Promise<void> => {
      let failed: string | undefined;
      try {
        await (
          await login()
        ).signIn({
          link: (url) => {
            flow.link = url;
            linked();
            changed();
          },
          code,
          signal: end.signal,
        });
      } catch (error) {
        failed = reasonOf(error);
      }
      signIn = undefined;
      if (failed === undefined) await replaced();
      else {
        problem = end.signal.aborted ? null : failed;
        changed();
      }
      linked();
    };
    problem = null;
    signIn = flow;
    flow.done = run();
    // The link takes seconds: every screen shows meanwhile that a sign-in began.
    changed();
    return flow;
  };

  const cancel = async (): Promise<void> => {
    const flow = signIn;
    flow?.end.abort();
    await flow?.done;
  };

  const known = async (): Promise<AccountState> => {
    // While Claude Code signs in it answers nothing else.
    if (!signIn && who === undefined) await read();
    return state();
  };

  const answers = {
    [ENGINE_METHODS.account]: async () => asJson(await known()),
    [ENGINE_METHODS.signIn]: async () => {
      await (signIn ?? begin()).linked;
      return asJson(state());
    },
    [ENGINE_METHODS.code]: (params: JsonValue) => {
      const { code } = (params ?? {}) as Partial<AccountCodeParams>;
      if (typeof code !== "string" || code.trim() === "") throw new HostError("invalid-params", "Give the `code` the page showed.");
      if (!signIn) throw new HostError("not-found", "No sign-in is under way. Start it again.");
      signIn.codeSent = true;
      signIn.giveCode(code.trim());
      changed();
      return asJson(state());
    },
    [ENGINE_METHODS.cancel]: async () => {
      await cancel();
      if (problem !== null) {
        problem = null;
        changed();
      }
      return asJson(state());
    },
    [ENGINE_METHODS.signOut]: async () => {
      await cancel();
      try {
        await (await login()).signOut();
      } catch (error) {
        problem = reasonOf(error);
        changed();
        return asJson(state());
      }
      await replaced();
      return asJson(state());
    },
  } satisfies Record<string, ApiHandler>;

  return {
    handlers: answers,
    async email() {
      if (who === undefined && !signIn) await read();
      return who?.email;
    },
    heard(limit) {
      const key = `${limit.kind} ${limit.about}`;
      const before = JSON.stringify(limits.get(key));
      limits.set(key, limit);
      if (JSON.stringify(limit) !== before) changed();
    },
    standing,
    state: known,
    tryAgain() {
      limits.clear();
      loginReplaced();
      changed();
    },
    stop: () => signIn?.end.abort(),
  };
}
