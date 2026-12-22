// A crewmate's sign: its project's icon, or the project's letters, in a ring of its state's colour, with the state's mark.

import type { ProjectIcon } from "pomade-kit/protocol";
import { type ReactElement, useContext, useState } from "react";

import { type CrewState, STATES } from "./crewState";
import styles from "./Face.module.css";
import { ProjectIcons } from "./projectIcons";
import type { CrewProject } from "./useCrew";
import { lettersOf } from "./words";

export function Face({ state, project }: { state: CrewState; project: CrewProject }): ReactElement {
  const { colour, mark, dashed } = STATES[state];
  const icon = useContext(ProjectIcons).get(project.id);
  return (
    <span className={styles.face} data-colour={colour} data-dashed={dashed} data-busy={state === "working" || state === "pausing" || undefined} data-held={state === "paused" || undefined} aria-hidden="true">
      <Sign icon={icon} name={project.name} />
      {mark !== undefined && <i className={styles.mark}>{mark}</i>}
    </span>
  );
}

function Sign({ icon, name }: { icon: ProjectIcon | undefined; name: string }): ReactElement {
  /** The picture that did not load. */
  const [broken, setBroken] = useState<string>();
  if (icon?.kind === "emoji") return <span className={styles.emoji}>{icon.text}</span>;
  if (icon === undefined || icon.url === broken) return <span className={styles.letters}>{lettersOf(name)}</span>;
  const { url, tint } = icon;
  // A mask says nothing of a picture it cannot load, so the mark holds the picture too, unseen.
  return (
    <span className={tint ? styles.tinted : styles.picture} style={tint ? { maskImage: `url(${JSON.stringify(url)})` } : undefined}>
      <img src={url} alt="" draggable={false} onError={() => setBroken(url)} />
    </span>
  );
}

export function StateWords({ state }: { state: CrewState }): ReactElement {
  const { label, colour } = STATES[state];
  return (
    <span className={styles.state} data-colour={colour}>
      {label}
    </span>
  );
}
