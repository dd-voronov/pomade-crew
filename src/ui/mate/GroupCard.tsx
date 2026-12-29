// The group in the main popup: its projects with what the crew may do in each, what merges without the Owner, the discarded work that is kept in them,
// and its GROUP.md.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useState } from "react";

import type { Access, GroupProject, ProjectAccess } from "../../groups/api";
import { Button } from "../core/Button";
import { CodeText } from "../core/CodeText";
import { SelectIcon } from "../core/icons";
import { BrowserTick, GuardNote, WITH_TICK } from "./BrowserTick";
import { act, makeDocument, setAccess, writeDocument } from "./crewCalls";
import { blocksOf } from "./document";
import styles from "./GroupCard.module.css";
import { KeptOfGroup } from "./KeptWork";
import { MergeAloneChoice } from "./MergeAlone";
import { PopupFrame } from "./PopupFrame";
import type { Crew, GroupDocument } from "./useCrew";
import { useBrowserChecks } from "./workCalls";

/** What was typed and not saved, over the version it was made from. `there` is what another wrote meanwhile, when a save found it. */
type Draft = { text: string; version: string | null; there?: GroupDocument };

/** Each group's draft, kept while the popup is closed. */
const drafts = new Map<string, Draft>();

const GONE = "Nothing was saved. Pomade does not have this group any more.";

/** Both texts are in sight, and not the projects above them. */
const toTop = (heading: HTMLElement | null): void => heading?.scrollIntoView({ block: "start" });

export type GroupCardProps = {
  host: HostClient;
  groupId: string;
  crew: Crew;
  now: number;
  tools: ReactNode;
  width: number | undefined;
  onChanged: () => void;
};

export function GroupCard({ host, groupId, crew, now, tools, width, onChanged }: GroupCardProps): ReactElement {
  const { name, projects, document, mate } = crew;
  const isOwn = mate.own === true;
  const checks = useBrowserChecks(host, groupId, isOwn, projects.filter(({ access }) => access === "read-only").map((project) => project.name));
  const [draft, setDraft] = useState(drafts.get(groupId));
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const change = (next: Draft | undefined) => {
    setDraft(next);
    if (next) drafts.set(groupId, next);
    else drafts.delete(groupId);
  };
  const run = (work: () => Promise<string | undefined>) => {
    setBusy(true);
    setRefusal(undefined);
    void work().then((said) => {
      setBusy(false);
      setRefusal(said);
      onChanged();
    });
  };
  const save = ({ text, version }: Draft) =>
    act("GROUP.md was not saved", async () => {
      const said = await writeDocument(host, { groupId, text, version });
      if (said.status === "missing") return GONE;
      change(said.status === "ok" ? undefined : { text, version: said.version, there: { text: said.text, version: said.version } });
      return undefined;
    });
  const make = () =>
    act("GROUP.md was not made", async () => {
      const made = await makeDocument(host, groupId);
      if (made.status === "missing") return GONE;
      change({ text: made.text ?? "", version: made.version });
      return undefined;
    });
  const { text } = document;
  const edit = draft ? undefined : (
    <Button size="small" onPress={busy ? undefined : text === null ? () => run(make) : () => change({ text, version: document.version })}>
      {text === null ? "Write it" : "Edit"}
    </Button>
  );
  const foot = draft && (
    <>
      <span className={styles.gap} />
      <Button onPress={busy ? undefined : () => change(undefined)}>{draft.there ? "Drop mine" : "Cancel"}</Button>
      <Button look="primary" onPress={busy ? undefined : () => run(() => save(draft))}>
        {draft.there ? "Save mine over it" : "Save"}
      </Button>
    </>
  );
  return (
    <PopupFrame tag="Group" name={`${name} · GROUP.md`} actions={edit} tools={tools} width={width} foot={foot}>
      {refusal !== undefined && (
        <p className={styles.refusal} role="alert">
          {refusal}
        </p>
      )}
      {draft?.there && (
        <p className={styles.refusal} role="alert">
          {draft.there.text === null ? "Not saved: GROUP.md was removed while you wrote." : "Not saved: GROUP.md was changed while you wrote. Take over what you need from the text there is now, then save yours."}
        </p>
      )}
      <div className={styles.body}>
        <h2>Projects and what the crew may do there</h2>
        {projects.length === 0 ? (
          <p className={styles.faint}>No project is in this group.</p>
        ) : (
          <ul className={styles.projects}>
            {projects.map((project) => (
              <li key={project.id} className={checks && WITH_TICK}>
                <span>{project.name}</span>
                <AccessChoice project={project} off={busy} onChoose={(access) => run(() => setAccess(host, project.id, access))} />
                {checks && project.access === "open" && <BrowserTick project={project} checks={checks} off={busy} />}
              </li>
            ))}
          </ul>
        )}
        {checks && <GuardNote readOnly={checks.readOnly} />}
        {isOwn && <MergeAloneChoice host={host} groupId={groupId} />}
        {isOwn && <KeptOfGroup host={host} groupId={groupId} projects={projects} now={now} />}
        <hr />
        {draft ? (
          <>
            {typeof draft.there?.text === "string" && (
              <>
                <h2 ref={toTop}>The text there is now</h2>
                <pre className={styles.there} role="region" aria-label="The text there is now" tabIndex={0}>
                  {draft.there.text}
                </pre>
                <h2>Your text</h2>
              </>
            )}
            <textarea
              className={styles.editor}
              aria-label="GROUP.md"
              autoFocus
              readOnly={busy}
              spellCheck={false}
              value={draft.text}
              onChange={({ target }) => change({ ...draft, text: target.value })}
            />
          </>
        ) : text === null ? (
          <p className={styles.faint}>There is no GROUP.md yet. Every crewmate of the group reads it before it starts.</p>
        ) : text.trim() === "" ? (
          <p className={styles.faint}>GROUP.md is empty.</p>
        ) : (
          <Document text={text} />
        )}
      </div>
    </PopupFrame>
  );
}

const OPEN: Readonly<Record<ProjectAccess["worksIn"], string>> = { worktree: "Open for work, in a worktree", folder: "Open for work, in the folder" };

function AccessChoice({ project: { name, access, worksIn }, off, onChoose }: { project: GroupProject & ProjectAccess; off: boolean; onChoose: (access: Access) => void }): ReactElement {
  return (
    <span className={styles.select}>
      <select
        aria-label={name}
        title={worksIn === "folder" ? "It has no git repository of its own: a crewmate works in its folder itself, one at a time, with no undo" : undefined}
        disabled={off}
        value={access}
        onChange={({ target }) => onChoose(target.value === "open" ? "open" : "read-only")}
      >
        <option value="open">{OPEN[worksIn]}</option>
        <option value="read-only">Read-only</option>
      </select>
      <SelectIcon />
    </span>
  );
}

const inline = (text: string): ReactNode => <CodeText>{text}</CodeText>;

function Document({ text }: { text: string }): ReactElement {
  return (
    <>
      {blocksOf(text).map((block, at) => {
        switch (block.kind) {
          case "heading":
            return <h2 key={at}>{inline(block.text)}</h2>;
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List key={at}>
                {block.items.map((item, index) => (
                  <li key={index}>{inline(item)}</li>
                ))}
              </List>
            );
          }
          case "paragraph":
            return <p key={at}>{inline(block.text)}</p>;
        }
      })}
    </>
  );
}
