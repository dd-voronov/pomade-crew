// Work that was discarded and is kept in the project's git: in the task's popup its own, in the group's all of it. "Bring
// it back" puts it on a branch; the project's files and the branch it is on stay as they are.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";

import type { KeptWork } from "../../engine/workApi";
import { Button } from "../core/Button";
import { fullTime } from "../core/time";
import styles from "./KeptWork.module.css";
import type { CrewProject } from "./useCrew";
import { bringBack, useKept } from "./workCalls";
import { discardedWords, listed, nameOfKept } from "./workWords";

const COPIED_MS = 2000;

type Back = {
  /** The branch the work is on again. */
  branch: string | null;
  button: ReactElement;
  /** Why the last press did nothing. */
  refusal: ReactElement | undefined;
};

/** The one button of a kept piece of work: it brings the work back, and then copies the name of its branch. */
function useBack({ host, groupId, project, work, about, onBack }: { host: HostClient; groupId: string; project: CrewProject; work: KeptWork; about?: string; onBack: () => void }): Back {
  const [busy, setBusy] = useState(false);
  /** Said of the work as it was then: once it is on a branch, by whatever hand, it does not hold. */
  const [refused, setRefused] = useState<{ words: string; branch: string | null }>();
  /** The branch as the press answered it, over the reading it was pressed on. */
  const [answered, setAnswered] = useState<{ over: KeptWork; branch: string }>();
  const branch = work.branch ?? (answered?.over === work ? answered.branch : null);
  const press = () => {
    setBusy(true);
    setRefused(undefined);
    void bringBack(host, { groupId, projectId: project.id, task: work.task }, project.name).then((said) => {
      setBusy(false);
      if ("refusal" in said) return setRefused({ words: said.refusal, branch });
      setAnswered({ over: work, branch: said.branch });
      onBack();
    });
  };
  const named = (words: string): { name?: string } => (about === undefined ? {} : { name: `${words}: ${about}` });
  return {
    branch,
    button:
      branch === null ? (
        <Button size="small" {...named("Bring it back")} hint={`Put it on a branch of its own in ${project.name}`} onPress={busy ? undefined : press}>
          Bring it back
        </Button>
      ) : (
        <CopyName branch={branch} {...named("Copy its name")} onRefused={(words) => setRefused(words === undefined ? undefined : { words, branch })} />
      ),
    refusal:
      refused?.branch !== branch ? undefined : (
        <p className={styles.refusal} role="alert">
          {refused.words}
        </p>
      ),
  };
}

function CopyName({ branch, name, onRefused }: { branch: string; name?: string; onRefused: (words: string | undefined) => void }): ReactElement {
  const [copied, setCopied] = useState<object>();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(undefined), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    onRefused(undefined);
    navigator.clipboard.writeText(branch).then(
      () => setCopied({}),
      (error: unknown) => {
        console.error("Crew: the branch's name was not copied", error);
        onRefused("The name was not copied. Select it and copy it yourself.");
      },
    );
  };
  // Both words keep their room, so nothing moves when one gives way to the other.
  return (
    <Button size="small" {...(name === undefined || copied ? {} : { name })} hint={`Copy ${branch}`} onPress={copy}>
      <span className={styles.either}>
        <span data-off={copied ? "" : undefined}>Copy its name</span>
        <span data-off={copied ? undefined : ""}>Copied</span>
      </span>
    </Button>
  );
}

const Branch = ({ children }: { children: ReactNode }): ReactElement => <code className={styles.branch}>{children}</code>;

/** Of one discarded task: nothing while none of its work is kept. */
export function KeptOfTask({ host, groupId, project, task }: { host: HostClient; groupId: string; project: CrewProject; task: string }): ReactElement | null {
  const { kept, reload } = useKept(host, { groupId, projectId: project.id, task });
  const work = kept?.kept[0];
  if (work) return <KeptBox host={host} groupId={groupId} project={project} work={work} onBack={reload} />;
  if (!kept || kept.unread.length === 0) return null;
  return (
    <div className={styles.box}>
      <div className={styles.words}>
        <p>Whether its work is kept can’t be told: {project.name} could not be read.</p>
      </div>
    </div>
  );
}

function KeptBox(props: { host: HostClient; groupId: string; project: CrewProject; work: KeptWork; onBack: () => void }): ReactElement {
  const { branch, button, refusal } = useBack(props);
  return (
    <div className={styles.box} role="group" aria-label="Its discarded work">
      <div className={styles.words}>
        {branch === null ? (
          <>
            <p>
              <b>Its work is kept.</b>
            </p>
            <p>Nothing of it is on main. You can have it on a branch of its own.</p>
          </>
        ) : (
          <>
            <p>
              <b>Its work is back</b> on the branch <Branch>{branch}</Branch> in {props.project.name}.
            </p>
            <p>The branch you are on and your files are as they were.</p>
          </>
        )}
      </div>
      {button}
      {refusal}
    </div>
  );
}

/** Of every project of the group, the newest first: nothing while there is none. */
export function KeptOfGroup({ host, groupId, projects, now }: { host: HostClient; groupId: string; projects: readonly CrewProject[]; now: number }): ReactElement | null {
  const { kept, reload } = useKept(host, { groupId });
  if (!kept || (kept.kept.length === 0 && kept.unread.length === 0)) return null;
  const projectOf = (id: string): CrewProject => projects.find((project) => project.id === id) ?? { id, name: "a project that is gone" };
  return (
    <>
      <h2>Discarded work that is kept</h2>
      {kept.kept.length > 0 && (
        <ul className={styles.list} aria-label="Discarded work that is kept">
          {kept.kept.map((work) => (
            <KeptRow key={`${work.projectId}/${work.task}`} host={host} groupId={groupId} project={projectOf(work.projectId)} work={work} now={now} onBack={reload} />
          ))}
        </ul>
      )}
      {kept.more > 0 && <p className={styles.faint}>{kept.more === 1 ? "One older one is kept too." : `${kept.more} older ones are kept too.`}</p>}
      {kept.unread.length > 0 && <p className={styles.faint}>{listed(kept.unread.map(({ projectId }) => projectOf(projectId).name))} could not be read, so what is kept there is not listed.</p>}
    </>
  );
}

function KeptRow(props: { host: HostClient; groupId: string; project: CrewProject; work: KeptWork; now: number; onBack: () => void }): ReactElement {
  const { project, work, now } = props;
  const name = nameOfKept(work);
  const { branch, button, refusal } = useBack({ ...props, about: name });
  return (
    <li>
      <div className={styles.words}>
        <span className={styles.name} title={name}>
          {name}
        </span>
        {branch === null ? (
          <span className={styles.where} title={fullTime(work.keptAt)}>
            {project.name} · {discardedWords(work.keptAt, now)}
          </span>
        ) : (
          <span className={styles.back}>
            Back on the branch <Branch>{branch}</Branch> in {project.name}
          </span>
        )}
      </div>
      {button}
      {refusal}
    </li>
  );
}
