// The line under a session's box: how full the context is, the model, the cost, and who started the agent. What has no
// room goes from its end.

import type { HostClient } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import type { SessionStatus } from "../../engine/sessionApi";
import { effortName } from "../../tasks/modelTexts";
import { agentName, exactDollars, fullModelName, levelOf, shareWords, tokenWords } from "../mate/words";
import { useSession } from "../mate/useSession";
import styles from "./Session.module.css";

export function StatusLine({ host, agent }: { host: HostClient; agent: SessionStatus }): ReactElement {
  const told = useSession(host, agent.session);
  const facts = told === "off" ? undefined : told;
  const { context, started } = agent;
  const model = agent.model ?? facts?.model;
  const effort = agent.effort ?? facts?.effort;
  const costUsd = agent.costUsd ?? facts?.costUsd;
  const full = context && context.max > 0 ? Math.min(100, (context.total / context.max) * 100) : 0;
  const share = context && shareWords(context.total, context.max);
  return (
    <div className={styles.status} role="group" aria-label="Status">
      {context && (
        <span className={styles.context} title={`The context holds ${context.total.toLocaleString("en-US")} of ${context.max.toLocaleString("en-US")} tokens`}>
          <span className={styles.full} data-level={levelOf(Math.round(full))} aria-hidden="true">
            <i style={{ width: `${full}%` }} />
          </span>
          {share} · {tokenWords(context.total)}
        </span>
      )}
      {model && (
        <span>
          {fullModelName(model)}
          {effort && `, ${effortName(effort).toLowerCase()}`}
        </span>
      )}
      {typeof costUsd === "number" && <span title="An estimate of what it cost">{exactDollars(costUsd)}</span>}
      {started && <span title={started.task?.title}>started by {agentName(started)}</span>}
    </div>
  );
}
