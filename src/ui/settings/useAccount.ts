import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback } from "react";

import { APP_ID } from "../../app";
import { ACCOUNT_CHANGED, type AccountState, ENGINE_METHODS } from "../../engine/api";
import { useLoaded } from "../core/backend";
import { inBackground } from "../core/log";

/** Claude Code starts for each answer, and takes seconds to give a link or to sign in. */
const ANSWER_WITHIN_MS = 60_000;
const ALSO: readonly string[] = [ACCOUNT_CHANGED];
const never = (): boolean => false;

type Act = "signIn" | "code" | "cancel" | "signOut";

export type Account = {
  /** Undefined until the backend answered. */
  state: AccountState | undefined;
  /** Reads it again, also who is signed in when that was not known. */
  look: () => void;
  /** Presses one of the account's methods; gives what it answered, or undefined when nobody did. */
  act: (what: Act, params?: JsonValue) => Promise<AccountState | undefined>;
  /** Opens a page of Claude's where the user's links open. */
  open: (url: string) => void;
};

/** The crew's one account and what can be done with it; one that works in terminals (`isOwn` false) has none. Its e-mail stays in this frame's memory. */
export function useAccount(host: HostClient, isOwn: boolean): Account {
  const call = useCallback((method: string, params: JsonValue = null) => host.apps.call<JsonValue>(APP_ID, method, params, { timeoutMs: ANSWER_WITHIN_MS }) as unknown as Promise<AccountState>, [host]);
  const load = useCallback(() => (isOwn ? call(ENGINE_METHODS.account) : Promise.resolve(undefined)), [call, isOwn]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, ALSO);
  return {
    state: loaded.status === "ready" ? loaded.value : undefined,
    look: reload,
    act: (what, params) =>
      call(ENGINE_METHODS[what], params).then(
        (state) => {
          reload();
          return state;
        },
        (error: unknown) => {
          console.error(`Crew: ${ENGINE_METHODS[what]} was not done`, error);
          reload();
          return undefined;
        },
      ),
    open: (url) => inBackground(host.tabs.openLink({ url }), "the sign-in page did not open"),
  };
}
