// What an update of Crew brought: a short card above the field, and the whole list in the middle.

import type { ReactElement } from "react";

import type { CrewUpdate } from "../../firstMate/api";
import { Button } from "../core/Button";
import { Sheet } from "./Middle";
import screen from "./Screen.module.css";
import styles from "./Update.module.css";

const SHOWN = 3;
const titleOf = ({ to }: CrewUpdate): string => `Crew is updated to ${to}`;
const Title = ({ update }: { update: CrewUpdate }): ReactElement => (
  <>
    {titleOf(update)}
    {update.from !== undefined && <span className={styles.from}> from {update.from}</span>}
  </>
);

export function UpdateCard({ update, onAll, onGotIt }: { update: CrewUpdate; onAll: () => void; onGotIt: () => void }): ReactElement {
  const changes = update.releases.flatMap((release) => release.changes);
  return (
    <div className={screen.receipt} role="group" aria-label={titleOf(update)}>
      <h2 className={styles.title}>
        <Title update={update} />
      </h2>
      <ul className={styles.first}>
        {changes.slice(0, SHOWN).map(({ title }) => (
          <li key={title}>{title}</li>
        ))}
      </ul>
      <div className={screen.choices}>
        <Button size="small" onPress={onAll}>
          {changes.length === 1 ? "Read more" : `All ${changes.length} changes`}
        </Button>
        <Button size="small" look="ghost" onPress={onGotIt}>
          Got it
        </Button>
      </div>
    </div>
  );
}

export const UpdateList = ({ update, onGotIt, onClose }: { update: CrewUpdate; onGotIt: () => void; onClose: () => void }): ReactElement => (
  <Sheet
    name={titleOf(update)}
    onClose={onClose}
    head={
      <h2>
        <Title update={update} />
      </h2>
    }
  >
    <div className={styles.list} tabIndex={0} role="group" aria-label="What changed">
      {update.releases.map(({ version, changes }) => (
        <section key={version} aria-label={version}>
          <h3>{version}</h3>
          <ul>
            {changes.map(({ title, text }) => (
              <li key={title}>
                <b>{title}</b>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
    <footer className={styles.foot}>
      <Button size="small" onPress={onGotIt}>
        Got it
      </Button>
    </footer>
  </Sheet>
);
