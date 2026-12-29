// The two popups behind the small buttons at the top edge: the First Mate's documents and its settings.

import type { HostClient } from "pomade-kit/sdk";
import { type Dispatch, type ReactElement, type ReactNode, type SetStateAction, useCallback, useEffect, useRef, useState } from "react";

import { FIRST_MATE_CHANGED, MATE_DOCUMENTS, type MateDocument, type MateDocumentAnswer, type MateSettings, type SetMateSettingsRequest } from "../../firstMate/api";
import { useLoaded } from "../core/backend";
import { Button } from "../core/Button";
import { SelectIcon } from "../core/icons";
import { Menu } from "../core/Menu";
import { DocumentText } from "../session/DocumentText";
import { readDocument, readSettings, setSettings, writeDocument } from "./calls";
import { Sheet } from "./Middle";
import parts from "./parts.module.css";
import styles from "./Popups.module.css";

const EVENTS = [FIRST_MATE_CHANGED] as const;
const never = (): boolean => false;

const ABOUT: Record<MateDocument, string> = { "WORKSPACE.md": "The workspace and its main folders", "CAPTAIN.md": "A short text on you" };

/** What is being written over which version. `there`: the text it met when it was to be saved, and which is not this version. */
export type Edit = { text: string; before: string; version: string | null; refusal?: string; there?: { text: string; version: string | null } };
export type Edits = Partial<Record<MateDocument, Edit>>;

export function Documents({ host, edits, onEdits, onClose }: { host: HostClient; edits: Edits; onEdits: Dispatch<SetStateAction<Edits>>; onClose: () => void }): ReactElement {
  const [shown, setShown] = useState<MateDocument>("WORKSPACE.md");
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const { loaded, reload } = useLoaded(host, useCallback(async (): Promise<MateDocumentAnswer & { name: MateDocument }> => ({ ...(await readDocument(host, shown)), name: shown }), [host, shown]), never, undefined, EVENTS);
  const read = loaded.status === "ready" && loaded.value.name === shown ? loaded.value : undefined;
  const edit = edits[shown];
  const editing = edit !== undefined;
  useEffect(() => {
    if (editing) field.current?.focus({ preventScroll: true });
  }, [editing, shown]);
  const change = (name: MateDocument, next: Edit | undefined) =>
    onEdits((all) => {
      if (next) return { ...all, [name]: next };
      const { [name]: _gone, ...rest } = all;
      return rest;
    });
  const save = () => {
    if (!edit) return;
    const { text } = edit;
    setSaving(true);
    void writeDocument(host, shown, text, edit.there ? edit.there.version : edit.version).then((answer) => {
      setSaving(false);
      if (answer.status === "refused") onEdits((all) => (all[shown] ? { ...all, [shown]: { ...all[shown], refusal: answer.reason } } : all));
      else if (answer.status === "changed")
        onEdits((all) => (all[shown] ? { ...all, [shown]: { ...all[shown], refusal: `Not saved: ${shown} was changed while you wrote. Take over what you need from the text there is now, then save yours.`, there: { text: answer.text ?? "", version: answer.version } } } : all));
      else {
        // What was typed while it was being saved stays.
        onEdits((all) => {
          const now = all[shown];
          if (now && now.text !== text) return { ...all, [shown]: { text: now.text, before: text, version: answer.version } };
          const { [shown]: _saved, ...rest } = all;
          return rest;
        });
        reload();
      }
    });
  };
  const tools = edit ? (
    <>
      <Button size="small" look="ghost" onPress={() => change(shown, undefined)}>
        {edit.there ? "Drop mine" : "Cancel"}
      </Button>
      <Button size="small" look="primary" onPress={saving || edit.text.trim() === "" ? undefined : save}>
        {edit.there ? "Save mine over it" : "Save"}
      </Button>
    </>
  ) : (
    <Button size="small" onPress={read ? () => change(shown, { text: read.text ?? "", before: read.text ?? "", version: read.version }) : undefined}>
      {read?.text === null ? "Write it" : "Edit"}
    </Button>
  );
  return (
    <Sheet
      name="Documents"
      grows
      onClose={onClose}
      tools={tools}
      head={
        <div className={parts.tabs} role="tablist" aria-label="Documents">
          {MATE_DOCUMENTS.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={shown === name} title={ABOUT[name]} onClick={() => setShown(name)}>
              {name}
              {edits[name] && edits[name].text !== edits[name].before && <i className={styles.unsaved} title="Not saved yet" />}
            </button>
          ))}
        </div>
      }
    >
      {edit?.refusal !== undefined && (
        <p className={styles.refusal} role="alert">
          {edit.refusal}
        </p>
      )}
      {edit?.there && (
        <pre className={styles.there} tabIndex={0} aria-label="The text there is now">
          {edit.there.text}
        </pre>
      )}
      {edit ? (
        <textarea ref={field} className={styles.editor} aria-label={shown} value={edit.text} onChange={({ target }) => change(shown, { ...edit, text: target.value })} />
      ) : read?.text === null ? (
        <p className={styles.nothing}>{ABOUT[shown]}. Nothing is written yet.</p>
      ) : (
        <article className={styles.document} tabIndex={0} aria-label={shown}>
          {read && <DocumentText text={read.text} wrapped />}
        </article>
      )}
    </Sheet>
  );
}

const MODELS = [
  ["haiku", "Haiku", "The cheapest; enough for passing on"],
  ["sonnet", "Sonnet", "Answers better, costs more"],
  ["opus", "Opus", "The best and the dearest"],
] as const;
const modelNamed = (model: string): string => MODELS.find(([id]) => id === model)?.[1] ?? model;

const Switch = ({ on, label, onTurn }: { on: boolean; label: string; onTurn: () => void }): ReactElement => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={styles.switch} data-in-a-row="" onClick={onTurn}>
    <i />
  </button>
);

/** `on`: until its settings are read. */
export function SettingsPopup({ host, on, onClose, onProblem }: { host: HostClient; on: boolean; onClose: () => void; onProblem: (reason: string) => void }): ReactElement {
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const { loaded, reload } = useLoaded(host, useCallback(() => readSettings(host), [host]), never, undefined, EVENTS);
  /** What was just chosen, until it is read again. */
  const [chosen, setChosen] = useState<MateSettings>();
  const read = loaded.status === "ready" ? loaded.value : undefined;
  useEffect(() => setChosen(undefined), [read]);
  const settings = chosen ?? read;
  const turn = (to: SetMateSettingsRequest) => {
    if (!settings) return;
    setChosen({ ...settings, ...to, model: to.model ?? settings.model });
    void setSettings(host, to).then((answer) => {
      if (answer.status === "refused") onProblem(answer.reason);
      setChosen(answer.status === "ok" ? answer.settings : undefined);
      reload();
    });
  };
  const isOn = settings?.on ?? on;
  const model = settings?.model.model;
  const ran = settings?.ran;
  const note = MODELS.find(([id]) => id === model)?.[2] ?? "";
  const rows: [name: string, about: string, control: ReactNode][] = [
    ["First Mate", "Off, it reads and sends nothing. The groups go on without it.", <Switch key="on" on={isOn} label="First Mate" onTurn={() => turn({ on: !isOn })} />],
    [
      "Model",
      ran && model !== undefined && ran.model !== model ? `Its last answer came from ${modelNamed(ran.model)}: ${modelNamed(model)} could not be used.` : note,
      model !== undefined && (
        <span
          key="model"
          className={parts.pick}
          onClick={({ currentTarget }) => {
            const { left, bottom } = currentTarget.getBoundingClientRect();
            setMenu({ x: left, y: bottom + 4 });
          }}
        >
          <Button size="small" name={`Model: ${modelNamed(model)}`} onPress={() => undefined}>
            {modelNamed(model)}
            <SelectIcon />
          </Button>
        </span>
      ),
    ],
    ["Reads the workspace’s CLAUDE.md", "Beside its own two documents. Off, it knows less and costs less.", settings && <Switch key="reads" on={settings.instructions} label="Reads the workspace’s CLAUDE.md" onTurn={() => turn({ instructions: !settings.instructions })} />],
  ];
  return (
    <Sheet name="Settings" onClose={onClose} head={<h2>Settings of the First Mate</h2>}>
      <div className={styles.settings}>
        {rows.map(([name, about, control]) => (
          <div key={name}>
            <span>
              <b>{name}</b>
              <small>{about}</small>
            </span>
            {control}
          </div>
        ))}
      </div>
      {menu && settings && <Menu at={menu} label="Model" onClose={() => setMenu(undefined)} items={MODELS.map(([id, label, says]) => ({ label, note: says, run: () => turn({ model: { model: id, effort: settings.model.effort } }) }))} />}
    </Sheet>
  );
}
