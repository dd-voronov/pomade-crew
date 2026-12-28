import type { ReactElement } from "react";

import { SelectIcon } from "../core/icons";
import styles from "./Crewmates.module.css";

type SelectProps = {
  label: string;
  hint?: string | undefined;
  /** What is saved, and its name; it stays selected when the options do not have it. */
  value: string;
  name: string;
  options: (readonly [id: string, name: string])[];
  missing?: boolean;
  /** `off`: dimmed. `waiting`: not to be pressed yet, and looks as it will. */
  state?: "on" | "off" | "waiting";
  onChange: (value: string) => void;
};

/** One choice out of a list, in the settings. */
export function Select({ label, hint, value, name, options, missing = false, state = "on", onChange }: SelectProps): ReactElement {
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
