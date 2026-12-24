import { type ReactElement, useId } from "react";

import { candidatesOf, firstMateCandidates, type Level, LEVEL_NAMES, LEVELS, type ModelPick, type ModelTable } from "../../tasks/models";
import { effortName } from "../../tasks/modelTexts";
import { effortFor, modelsToChoose, type ProjectRoster } from "../../tasks/projectRoster";
import { SelectIcon } from "../core/icons";
import { useNow } from "../core/useNow";
import { modelName } from "./choices";
import page from "./SettingsPage.module.css";
import styles from "./Crewmates.module.css";
import { type CrewLogin, crewStartNow, startNow, type StartNow } from "./startNow";

const ABOUT: Record<Level, string> = {
  low: "Config, docs, small chores",
  medium: "Building and fixing",
  high: "Plans, research, reviews",
  premium: "Only when you ask for it",
};

/** Who says a task's level, and which it has when nobody does: the engine's rules (`DEFAULT_ROUTING_POLICY`), and `DEFAULT_LEVEL`. */
const OWN_LEVEL = "The first mate says how hard a task is. If it does not, a change is Normal, a plan, research or a review is Hard, and a quick look or a chore is Simple.";
const TERMINAL_LEVEL = "The agent that starts a crewmate says how hard the task is, else it is Normal.";

type Props = {
  table: ModelTable;
  ticked: readonly string[];
  roster: ProjectRoster | "off" | undefined;
  onPick: (level: Level, pick: ModelPick) => void;
  /** With sessions of the crew's own: the first mates' row, and the login all of them run on, undefined until it is known. */
  own?: { firstMate: ModelPick; onFirstMate: (pick: ModelPick) => void; login: CrewLogin | undefined };
};

/** Which model and reasoning effort a crewmate starts with, by how hard its task is; in its own sessions, the first mates too. */
export function ModelLevels({ table, ticked, roster, onPick, own }: Props): ReactElement {
  const heading = useId();
  const now = useNow();
  const known = roster === "off" ? undefined : roster;
  const onLogin = (candidates: readonly ModelPick[]): StartNow | undefined => (roster && own?.login ? crewStartNow(candidates, known, own.login, now) : undefined);
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <div className={styles.head}>
        <h2 id={heading}>{own ? "Models" : "Models by difficulty"}</h2>
        <span>A start right now</span>
      </div>
      <p className={styles.hint}>
        {own ? OWN_LEVEL : TERMINAL_LEVEL} When a level’s model is used up, {own ? "Hard and the first mate run" : "Hard runs"} on Normal’s; Normal on Simple’s; Simple on Normal’s, then Hard’s. On demand never runs on another model by itself.
      </p>
      <div className={styles.block}>
        {own && (
          <Row
            name="First mate"
            about="Talks with you and leads the crew"
            start={onLogin(firstMateCandidates(own.firstMate, table))}
            pick={own.firstMate}
            hint="For your messages. News from the crew it reads with low effort."
            onPick={own.onFirstMate}
            {...{ ticked, roster }}
          />
        )}
        {LEVELS.map((level) => (
          <Row
            key={level}
            name={LEVEL_NAMES[level]}
            about={ABOUT[level]}
            start={own ? onLogin(candidatesOf(level, table)) : roster && startNow(level, table, known, ticked, now)}
            pick={table[level][0]}
            onPick={(pick) => onPick(level, pick)}
            {...{ ticked, roster }}
          />
        ))}
      </div>
    </section>
  );
}

type PickProps = {
  /** The row's. */
  name: string;
  pick: ModelPick;
  ticked: readonly string[];
  roster: ProjectRoster | "off" | undefined;
  /** What the pointer hears of the effort. */
  hint?: string;
  onPick: (pick: ModelPick) => void;
};

function Row({ about, start, ...pick }: PickProps & { about: string; start: StartNow | undefined }): ReactElement {
  return (
    <div className={styles.level} role="group" aria-label={pick.name}>
      <div>
        <b>{pick.name}</b>
        <div className={styles.faint}>{about}</div>
      </div>
      <Pick {...pick} />
      <div className={styles.now} data-bad={start?.bad || undefined}>
        <div>{start?.text}</div>
        <div className={styles.faint}>{start?.why}</div>
      </div>
    </div>
  );
}

function Pick({ name, hint, pick, ticked, roster, onPick }: PickProps): ReactElement {
  const known = roster === "off" ? undefined : roster;
  const { models, complete } = known ? modelsToChoose(known, ticked) : { models: [], complete: false };
  const model = models.find((each) => each.model === pick.model);
  const efforts = model?.efforts ?? null;
  const state = roster === "off" ? "off" : roster ? "on" : "waiting";
  return (
    <div className={styles.pick}>
      <Select
        label={`Model for ${name}`}
        value={pick.model}
        name={modelName(known, pick.model)}
        options={models.map((each) => [each.model, each.name])}
        missing={complete && !model}
        state={state}
        onChange={(chosen) => onPick({ model: chosen, effort: effortFor(models.find((each) => each.model === chosen)?.efforts ?? null, pick.effort) })}
      />
      {efforts?.length === 0 ? (
        <span className={styles.fixed}>No reasoning setting</span>
      ) : (
        <Select
          label={`Reasoning for ${name}`}
          hint={hint}
          value={pick.effort}
          name={effortName(pick.effort)}
          options={(efforts ?? []).map((each) => [each, effortName(each)])}
          missing={efforts !== null && !efforts.includes(pick.effort)}
          state={state}
          onChange={(effort) => onPick({ ...pick, effort })}
        />
      )}
    </div>
  );
}

type SelectProps = {
  label: string;
  hint?: string | undefined;
  /** What is saved, and its name; it stays selected when the options do not have it. */
  value: string;
  name: string;
  options: (readonly [id: string, name: string])[];
  missing: boolean;
  /** `off`: dimmed. `waiting`: not to be pressed yet, and looks as it will. */
  state: "on" | "off" | "waiting";
  onChange: (value: string) => void;
};

function Select({ label, hint, value, name, options, missing, state, onChange }: SelectProps): ReactElement {
  const saved = missing ? `${name} (missing)` : name;
  return (
    <span className={styles.select} data-state={state} data-missing={missing || undefined}>
      <select aria-label={label} title={missing ? saved : hint} value={value} disabled={state !== "on"} onChange={(event) => onChange(event.target.value)}>
        {!options.some(([id]) => id === value) && <option value={value}>{saved}</option>}
        {options.map(([id, each]) => (
          <option key={id} value={id}>
            {each}
          </option>
        ))}
      </select>
      <SelectIcon />
    </span>
  );
}
