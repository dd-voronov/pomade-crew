// The Agents app as a provider's tests need it: it checks a report as the real one does, keeps the last one of each
// session, and can be absent, silent or older.

import { checkReportAgentParams, checkReportSessionsParams, type ErrorCode, PROVIDER_REPORT_AGENT_METHOD, PROVIDER_REPORT_SESSIONS_METHOD, type ProviderAgent, type ProviderSession } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

export type StandInReports = {
  /** Why no call gets through, when none does. */
  down: ErrorCode | undefined;
  /** Every agent and every call of sessions it took. */
  agents: ProviderAgent[];
  calls: ProviderSession[][];
  /** The last report of each session, by its id. */
  sessions: Map<string, ProviderSession>;
  /** The messages of the sessions it refused. */
  refused: string[];
  /** How often it was asked, taken or not. */
  asked: number;
  api: Record<string, ApiHandler>;
};

export function standInReports(): StandInReports {
  const stand: StandInReports = { down: undefined, agents: [], calls: [], sessions: new Map(), refused: [], asked: 0, api: {} };
  const come = (): void => {
    stand.asked += 1;
    if (stand.down !== undefined) throw new HostError(stand.down, "It does not take this.");
  };
  stand.api = {
    [PROVIDER_REPORT_AGENT_METHOD]: (params) => {
      come();
      const checked = checkReportAgentParams(params);
      if (!checked.ok) throw new HostError("invalid-params", checked.message);
      stand.agents.push(checked.value);
      return {};
    },
    [PROVIDER_REPORT_SESSIONS_METHOD]: (params) => {
      come();
      const checked = checkReportSessionsParams(params);
      if (!checked.ok) throw new HostError("invalid-params", checked.message);
      const { sessions, refused } = checked.value;
      stand.calls.push(sessions);
      for (const session of sessions) stand.sessions.set(session.id, session);
      stand.refused.push(...refused.map(({ message }) => message));
      return { refused: refused.map((each) => ({ ...each })) };
    },
  };
  return stand;
}
