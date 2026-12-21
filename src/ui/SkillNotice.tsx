import type { HostClient, SkillLocation } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { APP_NAME } from "../app";
import styles from "./SkillNotice.module.css";

/** Where this Mac remembers that the notice was dismissed. */
const DISMISSED = "skillNoticeDismissed";

/**
 * Tells the user how to give an agent the skill Crew ships, until they dismiss it: Pomade links an
 * app's skill to no agent, and only it knows the folder of the installed build.
 */
export function SkillNotice({ host }: { host: HostClient }) {
  const [skill, setSkill] = useState<SkillLocation>();
  useEffect(() => {
    let shown = true;
    void Promise.all([host.info(), host.state.get<boolean>(DISMISSED)]).then(([info, dismissed]) => {
      if (shown && dismissed !== true) setSkill(info.skills[0]);
    });
    return () => {
      shown = false;
    };
  }, [host]);

  if (!skill) return null;
  const dismiss = () => {
    setSkill(undefined);
    void host.state.set(DISMISSED, true);
  };
  return (
    <aside className={styles.notice} aria-label="Skill for agents">
      <p>
        {APP_NAME} ships a skill that teaches an agent to write cards: {skill.name}
        {skill.path === null ? " (no local folder: a dev server serves it)" : <>, at <code>{skill.path}</code></>}. To give it to an agent, copy or link that
        folder into the agent’s skills folder.
      </p>
      <button type="button" onClick={dismiss}>
        Got it
      </button>
    </aside>
  );
}
