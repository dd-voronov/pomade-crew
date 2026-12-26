// Work that was discarded and is kept in the project's git: in the task's popup its own, in the group's all that still
// waits. "Bring it back" puts it on a branch and takes it off the group's list, "Delete" ends it for good; the project's
// files and the branch it is on stay as they are.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";

import type { KeptWork } from "../../engine/workApi";
import { Button } from "../core/Button";
import { fullTime } from "../core/time";
import styles from "./KeptWork.module.css";
import type { CrewProject } from "./useCrew";
import { bringBack, deleteKept, useKept } from "./workCalls";
import { deleteQuestion, discardedWords, listed, nameOfKept } from "./workWords";

const COPIED_MS = 2000;

function CopyName({ branch, onRefused }: { branch: string; onRefused: (words: string | undefined) => void }): ReactElement {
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
    <Button size="small" hint={`Copy ${branch}`} onPress={copy}>
      <span className={styles.either}>
        <span data-off={copied ? "" : undefined}>Copy its name</span>
        <span data-off={copied ? undefined : ""}>Copied</span>
      </span>
    </Button>
  );
}

const Refusal = ({ children }: { children: ReactNode }): ReactElement => (
  <p className={styles.refusal} role="alert">
    {children}
  </p>
);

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

function KeptBox({ host, groupId, project, work, onBack }: { host: HostClient; groupId: string; project: CrewProject; work: KeptWork; onBack: () => void }): ReactElement {
  const [busy, setBusy] = useState(false);
  /** Said of the work as it was then: once it is on a branch, by whatever hand, it does not hold. */
  const [refused, setRefused] = useState<{ words: string; branch: string | null }>();
  /** The branch as the press answered it, over the reading it was pressed on. */
  const [answered, setAnswered] = useState<{ over: KeptWork; branch: string }>();
  const { back } = work;
  const branch = answered?.over === work ? answered.branch : back?.isThere ? back.branch : null;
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
  return (
    <div className={styles.box} role="group" aria-label="Its discarded work">
      <div className={styles.words}>
        {branch !== null ? (
          <>
            <p>
              <b>Its work is back</b> on the branch <Branch>{branch}</Branch> in {project.name}.
            </p>
            <p>The branch you are on and your files are as they were.</p>
          </>
        ) : back ? (
          <>
            <p>
              <b>Its work was brought back</b> on the branch <Branch>{back.branch}</Branch> in {project.name}.
            </p>
            <p>That branch is gone, or does not have the work any more. You can bring it back again.</p>
          </>
        ) : (
          <>
            <p>
              <b>Its work is kept.</b>
            </p>
            <p>Nothing of it is on main. You can have it on a branch of its own. Group, at the top of this screen, lists it too.</p>
          </>
        )}
      </div>
      {branch === null ? (
        <Button size="small" hint={`Put it on a branch of its own in ${project.name}`} onPress={busy ? undefined : press}>
          Bring it back
        </Button>
      ) : (
        <CopyName branch={branch} onRefused={(words) => setRefused(words === undefined ? undefined : { words, branch })} />
      )}
      {refused?.branch === branch && <Refusal>{refused.words}</Refusal>}
    </div>
  );
}

/** What a press on this screen brought back. */
type Brought = { commit: string; name: string; branch: string; project: string };
/** What the first press on Delete asked of: one piece of work by its commit, or all that were listed then. */
type Asked = { commit: string } | { all: readonly KeptWork[] };

/** What waits in every project of the group, the newest first: nothing while there is none. */
export function KeptOfGroup({ host, groupId, projects, now }: { host: HostClient; groupId: string; projects: readonly CrewProject[]; now: number }): ReactElement | null {
  const { kept, reload } = useKept(host, { groupId });
  /** Said until the popup closes. */
  const [brought, setBrought] = useState<readonly Brought[]>([]);
  /** Off the list at once, before it is read again. */
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [asked, setAsked] = useState<Asked>();
  const [busy, setBusy] = useState(false);
  /** Why the last press did nothing; `about` is the commit of its row, null for all of them. */
  const [refused, setRefused] = useState<{ about: string | null; words: string }>();
  const works = kept?.kept.filter(({ commit }) => !gone.has(commit)) ?? [];
  if (!kept || (works.length === 0 && brought.length === 0 && kept.unread.length === 0)) return null;

  const projectOf = (id: string): CrewProject => projects.find((project) => project.id === id) ?? { id, name: "a project that is gone" };
  const leave = (commits: readonly string[]) => setGone((before) => new Set([...before, ...commits]));
  /** One press at a time, and it ends a question that was asked before it. */
  const does = async (work: () => Promise<{ about: string | null; words: string } | undefined>): Promise<void> => {
    setBusy(true);
    setAsked(undefined);
    setRefused(undefined);
    setRefused(await work());
    setBusy(false);
    reload();
  };
  const back = (work: KeptWork) => {
    const project = projectOf(work.projectId);
    void does(async () => {
      const said = await bringBack(host, { groupId, projectId: project.id, task: work.task }, project.name);
      if ("refusal" in said) return { about: work.commit, words: said.refusal };
      setBrought((before) => [...before, { commit: work.commit, name: work.key ?? work.task, branch: said.branch, project: project.name }]);
      leave([work.commit]);
      return undefined;
    });
  };
  const ask = (next: Asked) => {
    setRefused(undefined);
    setAsked(next);
  };
  const remove = (about: string | null, some: readonly KeptWork[]) =>
    void does(async () => {
      const words = await deleteKept(host, groupId, some, (id) => projectOf(id).name);
      if (words !== undefined) return { about, words };
      leave(some.map(({ commit }) => commit));
      return undefined;
    });
  const all = asked && "all" in asked ? asked.all : undefined;
  return (
    <>
      <div className={styles.head}>
        <h2>Discarded work that is kept</h2>
        {(works.length > 1 || all) && (
          <Button size="small" look="danger" hint="Delete all of it for good" onPress={busy ? undefined : () => (all ? remove(null, all) : ask({ all: works }))}>
            Delete all
          </Button>
        )}
        {all && <Refusal>{deleteQuestion(all.length, kept.more)}</Refusal>}
        {refused?.about === null && <Refusal>{refused.words}</Refusal>}
      </div>
      {brought.length > 0 && (
        <div role="status">
          <ul className={styles.list} aria-label="Brought back just now">
            {brought.map((each) => (
              <BroughtRow key={each.commit} {...each} />
            ))}
          </ul>
        </div>
      )}
      {works.length > 0 && (
        <ul className={styles.list} aria-label="Discarded work that is kept">
          {works.map((work) => {
            const { commit } = work;
            const isAsked = asked !== undefined && "commit" in asked && asked.commit === commit;
            return (
              <KeptRow
                key={commit}
                project={projectOf(work.projectId)}
                work={work}
                now={now}
                busy={busy}
                note={isAsked ? deleteQuestion(1, 0) : refused?.about === commit ? refused.words : undefined}
                onBack={() => back(work)}
                onDelete={() => (isAsked ? remove(commit, [work]) : ask({ commit }))}
              />
            );
          })}
        </ul>
      )}
      {kept.more > 0 && <p className={styles.faint}>{kept.more === 1 ? "One older one is kept too." : `${kept.more} older ones are kept too.`}</p>}
      {kept.unread.length > 0 && <p className={styles.faint}>{listed(kept.unread.map(({ projectId }) => projectOf(projectId).name))} could not be read, so what is kept there is not listed.</p>}
    </>
  );
}

function BroughtRow({ name, branch, project }: Brought): ReactElement {
  const [refused, setRefused] = useState<string>();
  return (
    <li>
      <div className={styles.words}>
        <span className={styles.back}>
          <b>{name}</b> is back on the branch <Branch>{branch}</Branch> in {project}.
        </span>
      </div>
      <CopyName branch={branch} onRefused={setRefused} />
      {refused !== undefined && <Refusal>{refused}</Refusal>}
    </li>
  );
}

type KeptRowProps = {
  project: CrewProject;
  work: KeptWork;
  now: number;
  /** A press is under way somewhere in the list. */
  busy: boolean;
  /** What the last press on it asks, or why it did nothing. */
  note: string | undefined;
  onBack: () => void;
  onDelete: () => void;
};

function KeptRow({ project, work, now, busy, note, onBack, onDelete }: KeptRowProps): ReactElement {
  const name = nameOfKept(work);
  return (
    <li>
      <div className={styles.words}>
        <span className={styles.name} title={name}>
          {name}
        </span>
        <span className={styles.where} title={fullTime(work.keptAt)}>
          {project.name} · {discardedWords(work.keptAt, now)}
        </span>
      </div>
      <div className={styles.buttons}>
        <Button size="small" name={`Bring it back: ${name}`} hint={`Put it on a branch of its own in ${project.name}`} onPress={busy ? undefined : onBack}>
          Bring it back
        </Button>
        <Button size="small" look="danger" name={`Delete: ${name}`} hint="Delete it for good" onPress={busy ? undefined : onDelete}>
          Delete
        </Button>
      </div>
      {note !== undefined && <Refusal>{note}</Refusal>}
    </li>
  );
}
