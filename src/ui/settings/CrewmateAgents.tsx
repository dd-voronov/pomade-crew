import { type ReactElement, useId } from "react";

import { claudeAgents, type ProjectRoster } from "../../tasks/projectRoster";
import { capital } from "./choices";
import page from "./SettingsPage.module.css";
import styles from "./Crewmates.module.css";

type Props = { ticked: readonly string[]; roster: ProjectRoster | "off"; onTick: (ticked: string[]) => void };

/** Which agents may be crewmates. */
export function CrewmateAgents({ ticked, roster, onTick }: Props): ReactElement {
  const heading = useId();
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <div className={styles.head}>
        <h2 id={heading}>Agents for crewmates</h2>
      </div>
      <p className={styles.hint}>Crew starts the one with the most room among these. A project’s own list of agents still applies.</p>
      <div className={styles.block}>
        {roster === "off" ? <p className={styles.none}>The Agents app is off, so its agents and limits are not known.</p> : <Agents ticked={ticked} roster={roster} onTick={onTick} />}
      </div>
    </section>
  );
}

function Agents({ ticked, roster, onTick }: { ticked: readonly string[]; roster: ProjectRoster; onTick: (ticked: string[]) => void }): ReactElement {
  const agents = claudeAgents(roster);
  const accountOf = (id: string | null): string => {
    const account = roster.accounts.find((each) => each.id === id);
    return account?.name ?? (account?.plan ? capital(account.plan) : "");
  };
  const rows = [
    ...agents.map(({ agent, name, account }) => ({ agent, name, note: accountOf(account) })),
    // One that is gone stays until it is unticked.
    ...ticked.filter((agent) => !agents.some((each) => each.agent === agent)).map((agent) => ({ agent, name: agent, note: "missing" })),
  ];
  if (rows.length === 0) return <p className={styles.none}>The Agents app has no Claude agent.</p>;
  return (
    <>
      {rows.map(({ agent, name, note }) => (
        <label key={agent} className={styles.agent}>
          <input type="checkbox" checked={ticked.includes(agent)} onChange={(event) => onTick(event.target.checked ? [...ticked, agent] : ticked.filter((each) => each !== agent))} />
          <span>{name}</span>
          <span className={styles.faint}>{note}</span>
        </label>
      ))}
    </>
  );
}
