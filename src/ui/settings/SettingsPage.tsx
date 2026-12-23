import type { HostClient, JsonValue, SkillLocation } from "pomade-kit/sdk";
import { type ReactElement, useEffect, useId, useState } from "react";

import { CREWMATE_AGENTS_KEY, crewmateAgentsOf, MODEL_TABLE_KEY, modelTableOf, withPick } from "../../tasks/models";
import { CARD_WIDTHS, type CardWidth } from "../cards/CardView";
import { useCardWidth } from "../cards/cardWidth";
import { useSaved } from "../core/useSaved";
import { useSessions } from "../core/useSessions";
import { SKILL_TITLE, SkillWords } from "../SkillWords";
import { CrewmateAgents } from "./CrewmateAgents";
import { ModelLevels } from "./ModelLevels";
import styles from "./SettingsPage.module.css";
import { SignIn } from "./SignIn";
import { useAccount } from "./useAccount";
import { useProjectRoster } from "./useProjectRoster";

const NAMES: Record<CardWidth, string> = { 560: "Regular, 560 px", 800: "Wide, 800 px" };

/** Crew's settings, in its tab. */
export function SettingsPage({ host }: { host: HostClient }): ReactElement {
  const [width, saveWidth] = useCardWidth(host);
  const [savedTable, saveTable] = useSaved<JsonValue>(host, MODEL_TABLE_KEY);
  const [savedAgents, saveAgents] = useSaved<JsonValue>(host, CREWMATE_AGENTS_KEY);
  const roster = useProjectRoster(host);
  const sessions = useSessions(host);
  const table = modelTableOf(savedTable);
  const ticked = crewmateAgentsOf(savedAgents);
  const [skill, setSkill] = useState<SkillLocation>();
  const skillHeading = useId();
  useEffect(() => {
    let shown = true;
    void host.info().then(({ skills }) => {
      if (shown) setSkill(skills[0]);
    });
    return () => {
      shown = false;
    };
  }, [host]);
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>Crew settings</h1>
      </header>
      <div className={styles.body}>
        {savedTable !== undefined && savedAgents !== undefined && sessions && (
          <>
            {sessions === "own" && <CrewSignIn host={host} />}
            <ModelLevels table={table} ticked={ticked} roster={roster} onPick={(level, pick) => saveTable(withPick(table, level, pick))} />
            {/* How long the list of agents is comes with the answer: what stands below waits, so nothing moves. */}
            {roster && (
              <>
                {sessions === "terminals" && <CrewmateAgents ticked={ticked} roster={roster} onTick={saveAgents} />}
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
                {skill && (
                  <section className={styles.setting} aria-labelledby={skillHeading}>
                    <h2 id={skillHeading}>{SKILL_TITLE}</h2>
                    <p className={styles.words}>
                      <SkillWords skill={skill} />
                    </p>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}

/** Apart, so that a backend without an account is not asked for one. */
function CrewSignIn({ host }: { host: HostClient }): ReactElement {
  return <SignIn account={useAccount(host)} />;
}
