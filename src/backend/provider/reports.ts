// Reports Crew's agent and its sessions to the Agents app (`provider.reportAgent`, `provider.reportSessions`). All of it
// goes at each connection to Pomade, since that app shows an agent only in a run of Pomade that brought its report, and
// each time that app says it is ready. In between goes what changed. A report says all of a session's facts and changes
// nothing when it comes again, so what was sent is remembered only to spare calls.
//
// Nothing waits for a report. What the Agents app did not take stays due and goes with the next report of either kind.
// A session refused by itself stays unreported until its facts change, or all goes again.

import { checkReportSessionsResult, type JsonValue, PROVIDER_REPORT_AGENT_METHOD, PROVIDER_REPORT_SESSIONS_METHOD, type ProviderSession, REPORT_SESSIONS_MAX, SESSIONS_APP_ID } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { CREW_AGENT, type SessionFacts } from "./facts.ts";

/** The Agents app's event: it serves the calls from now on, after each start of its own. */
export const AGENTS_READY = `${SESSIONS_APP_ID}:provider.ready`;

export type Reports = {
  /** Reports the agent and every session, past ones too. */
  all(): void;
  /** A task or a first mate changed: reports what is not as it was reported last. */
  look(): void;
  stop(): void;
};

export type ReportsPace = {
  /** How long a look waits for more changes. */
  settleMs: number;
  /** The pauses before each new try of a call that got no answer; after the last one it is not tried by itself. */
  retryMs: readonly number[];
};

export type ReportsOptions = {
  /** Pomade; undefined while it is away. */
  host: () => Pick<HostClient, "apps"> | undefined;
  facts: SessionFacts;
  say: (words: string) => void;
  pace?: Partial<ReportsPace>;
};

const PACE: ReportsPace = { settleMs: 100, retryMs: [5000, 20_000, 60_000] };

/** A session's facts, and the text that tells whether they changed. */
type Facts = { session: ProviderSession; text: string };

/** Trying again changes nothing: the Agents app is not there, or does not take such a call. */
const FINAL: readonly string[] = ["app-absent", "unknown-method", "invalid-params", "capability-denied"];

export function agentsReports({ host, facts, say, pace }: ReportsOptions): Reports {
  const { settleMs, retryMs } = { ...PACE, ...pace };
  /** A new object each time the agent is to be reported. */
  let dueAgent: object | undefined;
  const due = new Map<string, Facts>();
  /** The text of each session as it was taken or refused last. */
  const told = new Map<string, string>();
  let settling: NodeJS.Timeout | undefined;
  let retry: NodeJS.Timeout | undefined;
  let tries = 0;
  /** How often a report was asked for: a call that failed meanwhile is made again. */
  let asked = 0;
  let lastSaid: string | undefined;
  let stopped = false;
  /** For after an await, where the compiler takes an earlier look at `stopped` to hold still. */
  const hasStopped = (): boolean => stopped;

  const sendAgent = async ({ apps }: Pick<HostClient, "apps">): Promise<void> => {
    const sent = dueAgent;
    try {
      await apps.call(SESSIONS_APP_ID, PROVIDER_REPORT_AGENT_METHOD, CREW_AGENT as unknown as JsonValue);
    } catch (error) {
      if (!(error instanceof HostError) || error.code !== "invalid-params") throw error;
      say(`the Agents app refused Crew's agent: ${error.message}`);
    }
    if (dueAgent === sent) dueAgent = undefined;
  };

  const sendSessions = async ({ apps }: Pick<HostClient, "apps">): Promise<void> => {
    const batch = [...due].slice(0, REPORT_SESSIONS_MAX);
    const answer = await apps.call(SESSIONS_APP_ID, PROVIDER_REPORT_SESSIONS_METHOD, { sessions: batch.map(([, { session }]) => session) } as unknown as JsonValue);
    const refused = checkReportSessionsResult(answer);
    if (refused === null) throw new Error("its answer cannot be read");
    for (const { index, message } of refused) say(`the Agents app refused the session ${batch[index]?.[0] ?? index}: ${message}`);
    for (const [id, sent] of batch) {
      told.set(id, sent.text);
      // It may have become due anew while the call was on its way.
      if (due.get(id) === sent) due.delete(id);
    }
  };

  /** The one place that decides whether a call that failed is made again by itself, and when. */
  const failed = (error: unknown): void => {
    const code = error instanceof HostError ? error.code : undefined;
    const words = error instanceof Error ? error.message : String(error);
    if (lastSaid !== (code ?? words)) say(`the Agents app was not told of Crew's sessions yet: ${words}`);
    lastSaid = code ?? words;
    const pause = code !== undefined && FINAL.includes(code) ? undefined : retryMs[tries];
    if (pause === undefined) return;
    tries += 1;
    retry = setTimeout(send, pause).unref();
  };

  const sendAll = async (): Promise<void> => {
    while (!hasStopped() && (dueAgent || due.size > 0)) {
      const pomade = host();
      // The next connection reports everything.
      if (!pomade) return;
      const before = asked;
      try {
        await (dueAgent ? sendAgent(pomade) : sendSessions(pomade));
        tries = 0;
        lastSaid = undefined;
      } catch (error) {
        if (hasStopped()) return;
        if (asked === before) return failed(error);
      }
    }
  };
  let sending: Promise<void> | undefined;
  /** One call at a time, so an older report never comes after a newer one. */
  function send(): void {
    clearTimeout(retry);
    sending ??= sendAll().finally(() => (sending = undefined));
  }
  const report = (): void => {
    asked += 1;
    tries = 0;
    send();
  };

  /** Notes what is to be reported; false when there is nothing new. */
  const note = (past: boolean): boolean => {
    let isNew = false;
    try {
      for (const session of facts(past)) {
        const text = JSON.stringify(session);
        if ((due.get(session.id)?.text ?? told.get(session.id)) === text) continue;
        due.set(session.id, { session, text });
        isNew = true;
      }
    } catch (error) {
      say(`Crew's sessions could not be looked at: ${String(error)}`);
    }
    return isNew;
  };

  return {
    all() {
      if (stopped) return;
      dueAgent = {};
      due.clear();
      told.clear();
      note(true);
      report();
    },
    look() {
      if (stopped) return;
      settling ??= setTimeout(() => {
        settling = undefined;
        if (note(false)) report();
      }, settleMs);
    },
    stop() {
      stopped = true;
      clearTimeout(settling);
      clearTimeout(retry);
    },
  };
}
