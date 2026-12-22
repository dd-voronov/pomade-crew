import type { SkillLocation } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import { APP_NAME } from "../app";
import styles from "./SkillWords.module.css";

export const SKILL_TITLE = "Skill for agents";

/** The skill Crew ships, its folder and how to give it to an agent. */
export function SkillWords({ skill }: { skill: SkillLocation }): ReactElement {
  return (
    <>
      {APP_NAME} ships a skill that teaches an agent to write cards: {skill.name}
      {skill.path === null ? " (no local folder: a dev server serves it)" : <>, at <code className={styles.folder}>{skill.path}</code></>}. To give it
      to an agent, copy or link that folder into the agent’s skills folder.
    </>
  );
}
