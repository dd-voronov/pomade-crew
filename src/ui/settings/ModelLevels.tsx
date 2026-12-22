import { type ReactElement, useId } from "react";

import { type Level, LEVEL_NAMES, LEVELS, type ModelPick, type ModelTable } from "../../tasks/models";
import { effortName } from "../../tasks/modelTexts";
import type { ProjectRoster } from "../../tasks/projectRoster";
import { useNow } from "../core/useNow";
import { effortFor, modelName, modelsToChoose } from "./choices";
import page from "./SettingsPage.module.css";
import styles from "./Crewmates.module.css";
import { startNow } from "./startNow";

const ABOUT: Record<Level, string> = {
  low: "Config, docs, small chores",
  medium: "Building or fixing from a clear plan",
  high: "Plans, research, unclear work",
  premium: "Only when you ask for it",
};

type Props = { table: ModelTable; ticked: readonly string[]; roster: ProjectRoster | "off" | undefined; onPick: (level: Level, pick: ModelPick) => void };

/** Which model and reasoning effort a crewmate starts with, by how hard its task is. */
export function ModelLevels({ table, ticked, roster, onPick }: Props): ReactElement {
  const heading = useId();
  const now = useNow();
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <div className={styles.head}>
        <h2 id={heading}>Models by difficulty</h2>
        <span>A start right now</span>
      </div>
      <p className={styles.hint}>
        The agent that starts a crewmate says how hard the task is, else it is Normal. When a level’s model is used up, Hard runs on Normal’s; Normal on Hard’s, then Simple’s; Simple on Normal’s, then Hard’s. On demand never runs on another model by itself.
      </p>
      <div className={styles.block}>
        {LEVELS.map((level) => {
          const start = roster && startNow(level, table, roster === "off" ? undefined : roster, ticked, now);
          return (
            <div key={level} className={styles.level} role="group" aria-label={LEVEL_NAMES[level]}>
              <div>
                <b>{LEVEL_NAMES[level]}</b>
                <div className={styles.faint}>{ABOUT[level]}</div>
              </div>
              <Pick level={level} pick={table[level][0]} ticked={ticked} roster={roster} onPick={(pick) => onPick(level, pick)} />
              <div className={styles.now} data-bad={start?.bad || undefined}>
                <div>{start?.text}</div>
                <div className={styles.faint}>{start?.why}</div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

type PickProps = { level: Level; pick: ModelPick; ticked: readonly string[]; roster: ProjectRoster | "off" | undefined; onPick: (pick: ModelPick) => void };

function Pick({ level, pick, ticked, roster, onPick }: PickProps): ReactElement {
  const known = roster === "off" ? undefined : roster;
  const { models, complete } = known ? modelsToChoose(known, ticked) : { models: [], complete: false };
  const model = models.find((each) => each.model === pick.model);
  const efforts = model?.efforts ?? null;
  const state = roster === "off" ? "off" : roster ? "on" : "waiting";
  return (
    <div className={styles.pick}>
      <Select
        label={`Model for ${LEVEL_NAMES[level]}`}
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
          label={`Reasoning for ${LEVEL_NAMES[level]}`}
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
  /** What is saved, and its name; it stays selected when the options do not have it. */
  value: string;
  name: string;
  options: (readonly [id: string, name: string])[];
  missing: boolean;
  /** `off`: dimmed. `waiting`: not to be pressed yet, and looks as it will. */
  state: "on" | "off" | "waiting";
  onChange: (value: string) => void;
};

function Select({ label, value, name, options, missing, state, onChange }: SelectProps): ReactElement {
  const saved = missing ? `${name} (missing)` : name;
  return (
    <span className={styles.select} data-state={state} data-missing={missing || undefined}>
      <select aria-label={label} title={missing ? saved : undefined} value={value} disabled={state !== "on"} onChange={(event) => onChange(event.target.value)}>
        {!options.some(([id]) => id === value) && <option value={value}>{saved}</option>}
        {options.map(([id, each]) => (
          <option key={id} value={id}>
            {each}
          </option>
        ))}
      </select>
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path d="M3 4.5 6 7.5 9 4.5" />
      </svg>
    </span>
  );
}
