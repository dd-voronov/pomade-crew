import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import type { AccountState } from "../../engine/api";
import { AGENTS_APP, agentsOnAccount, LIMITS_LIST, type ProjectRoster } from "../../tasks/projectRoster";
import { isSilent } from "../core/backend";
import type { CrewLogin } from "./startNow";

/** Whose limits hold for the crew: the agents on the same account, asked again with each new roster. Undefined until it is known. */
export function useCrewLogin(host: HostClient, account: AccountState | undefined, roster: ProjectRoster | "off" | undefined): CrewLogin | undefined {
  const login = account?.login;
  const email = login?.status === "signed-in" ? (login.email ?? "") : undefined;
  const [found, setFound] = useState<{ email: string; agents: readonly string[] }>();
  useEffect(() => {
    if (!email || !roster || roster === "off") return;
    let current = true;
    host.apps.call(AGENTS_APP, LIMITS_LIST).then(
      (listed) => {
        if (current) setFound({ email, agents: agentsOnAccount(listed, email) });
      },
      (error: unknown) => {
        if (!isSilent(error)) console.error("Crew: the accounts of the agents could not be read", error);
        if (current) setFound({ email, agents: [] });
      },
    );
    return () => {
      current = false;
    };
  }, [host, email, roster]);
  if (!login || !roster) return undefined;
  if (login.status === "signed-out" || account.signInAgain) return { signedIn: false, agents: [] };
  if (!email || roster === "off") return { signedIn: true, agents: [] };
  return found?.email === email ? { signedIn: true, agents: found.agents } : undefined;
}
