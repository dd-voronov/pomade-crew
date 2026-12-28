import type { HostClient, JsonValue, SkillLocation } from "pomade-kit/sdk";
import { type ReactElement, useEffect, useId, useState } from "react";

import { APP_VERSION } from "../../app";
import { GENERAL_INSTRUCTIONS, KEEP_AWAKE } from "../../engine/fileSwitch";
import { CREWMATE_AGENTS_KEY, crewmateAgentsOf, GROUP_LEADER_MODEL_KEY, groupLeaderPickOf, MODEL_TABLE_KEY, modelTableOf, withPick } from "../../tasks/models";
import { CARD_WIDTHS, type CardWidth } from "../cards/CardView";
import { useCardWidth } from "../cards/cardWidth";
import { useSaved } from "../core/useSaved";
import { useSessions } from "../core/useSessions";
import { SKILL_TITLE, SkillWords } from "../SkillWords";
import { CrewmateAgents } from "./CrewmateAgents";
import { GeneralInstructions } from "./GeneralInstructions";
import { HowCrewRuns } from "./HowCrewRuns";
import { KeepAwake } from "./KeepAwake";
import { Limits } from "./Limits";
import { ModelLevels } from "./ModelLevels";
import { Runbooks } from "./Runbooks";
import styles from "./SettingsPage.module.css";
import { SignIn } from "./SignIn";
import { type Account, useAccount } from "./useAccount";
import { useCrewLogin } from "./useCrewLogin";
import { useFileSwitch } from "./useFileSwitch";
import { useLimits } from "./useLimits";
import { useProjectRoster } from "./useProjectRoster";
import { useSwitch } from "./useSwitch";

const NAMES: Record<CardWidth, string> = { 560: "Regular, 560 px", 800: "Wide, 800 px" };

const PAGES = [
  ["general", "General"],
  ["runbooks", "Runbooks"],
] as const;

/** Crew's settings, in its tab: one page for both ways the crew works, as the switch between them is made on it. */
export function SettingsPage({ host }: { host: HostClient }): ReactElement {
  const sessions = useSessions(host);
  const isOwn = sessions === "own";
  const way = useSwitch(host, sessions);
  const account = useAccount(host, isOwn);
  const [picked, setPicked] = useState<(typeof PAGES)[number][0]>("general");
  const shown = isOwn ? picked : "general";
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>Crew settings</h1>
        {isOwn && (
          <div className={styles.pages}>
            {PAGES.map(([id, name]) => (
              <button key={id} type="button" aria-pressed={shown === id} onClick={() => setPicked(id)}>
                {name}
              </button>
            ))}
          </div>
        )}
        <span className={styles.version} title="The version of Crew">
          v{APP_VERSION}
        </span>
      </header>
      {/* Each page begins at its top. */}
      <div key={shown} className={styles.body}>
        {shown === "runbooks" && <Runbooks host={host} />}
        {/* What waits on the other way is one line more: nothing is shown before it is known, so nothing moves. */}
        {shown === "general" && sessions && way.asked && (
          <>
            <HowCrewRuns on={sessions} way={way} signedIn={account.state && account.state.login.status !== "signed-out"} />
            {isOwn ? <OwnGeneral host={host} account={account} /> : <TerminalSettings host={host} />}
          </>
        )}
      </div>
    </main>
  );
}

/** Of a crew that works in its own sessions. */
function OwnGeneral({ host, account }: { host: HostClient; account: Account }): ReactElement | null {
  const [savedTable, saveTable] = useSaved<JsonValue>(host, MODEL_TABLE_KEY);
  const [savedMate, saveMate] = useSaved<JsonValue>(host, GROUP_LEADER_MODEL_KEY);
  const roster = useProjectRoster(host);
  const login = useCrewLogin(host, account.state, roster);
  const general = useFileSwitch(host, GENERAL_INSTRUCTIONS);
  const awake = useFileSwitch(host, KEEP_AWAKE);
  const limits = useLimits(host);
  // How tall the sign-in is comes with its answer: what stands below waits, so nothing moves.
  if (savedTable === undefined || savedMate === undefined || !account.state || general.on === undefined || awake.on === undefined || !limits.limits) return <SignIn account={account} />;
  const table = modelTableOf(savedTable);
  return (
    <>
      <SignIn account={account} />
      <ModelLevels
        table={table}
        ticked={login?.agents ?? []}
        roster={roster}
        onPick={(level, pick) => saveTable(withPick(table, level, pick))}
        own={{ groupLeader: groupLeaderPickOf(savedMate, table), onGroupLeader: saveMate, login }}
      />
      <Limits kept={{ ...limits, limits: limits.limits }} />
      <GeneralInstructions kept={{ ...general, on: general.on }} />
      <KeepAwake kept={{ ...awake, on: awake.on }} />
      <Width host={host} />
    </>
  );
}

/** Of a crew that works in Pomade's terminals. */
function TerminalSettings({ host }: { host: HostClient }): ReactElement | null {
  const [savedTable, saveTable] = useSaved<JsonValue>(host, MODEL_TABLE_KEY);
  const [savedAgents, saveAgents] = useSaved<JsonValue>(host, CREWMATE_AGENTS_KEY);
  const roster = useProjectRoster(host);
  if (savedTable === undefined || savedAgents === undefined) return null;
  const table = modelTableOf(savedTable);
  const ticked = crewmateAgentsOf(savedAgents);
  return (
    <>
      <ModelLevels table={table} ticked={ticked} roster={roster} onPick={(level, pick) => saveTable(withPick(table, level, pick))} />
      {/* How long the list of agents is comes with the answer: what stands below waits, so nothing moves. */}
      {roster && (
        <>
          <CrewmateAgents ticked={ticked} roster={roster} onTick={saveAgents} />
          <Width host={host} />
          <Skill host={host} />
        </>
      )}
    </>
  );
}

function Width({ host }: { host: HostClient }): ReactElement {
  const [width, saveWidth] = useCardWidth(host);
  return (
    <fieldset className={styles.setting}>
      <legend>Card width</legend>
      <div className={styles.choices}>
        {CARD_WIDTHS.map((each) => (
          <label key={each} className={styles.choice}>
            <input type="radio" name="width" checked={width === each} onChange={() => saveWidth(each)} />
            {NAMES[each]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Skill({ host }: { host: HostClient }): ReactElement | null {
  const [skill, setSkill] = useState<SkillLocation>();
  const heading = useId();
  useEffect(() => {
    let current = true;
    void host.info().then(({ skills }) => {
      if (current) setSkill(skills[0]);
    });
    return () => {
      current = false;
    };
  }, [host]);
  if (!skill) return null;
  return (
    <section className={styles.setting} aria-labelledby={heading}>
      <h2 id={heading}>{SKILL_TITLE}</h2>
      <p className={styles.words}>
        <SkillWords skill={skill} />
      </p>
    </section>
  );
}
