import { type MouseEvent, type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { amountOf, amountText, countOf, type CrewLimits, MOST_CREWMATES } from "../../engine/limits";
import { MinusIcon, PlusIcon } from "../core/icons";
import { PRESSED_IN_A_ROW } from "../core/presses";
import crew from "./Crewmates.module.css";
import { COST_CHOICES, costChoice, costWords, OWN_AMOUNT, summaryChoices, summaryPointOf } from "./limitChoices";
import styles from "./Limits.module.css";
import { Select } from "./Select";
import page from "./SettingsPage.module.css";
import type { LimitsKept } from "./useLimits";

const PLACES = "Agents at work at once";
const COST = "Cost of a crewmate’s task";
const LEAD_COST = "Cost of a team lead’s task";
const SUMMARY = "Sum up a long conversation";

/** The limits of a crew in its own sessions, one choice for all groups. */
export function Limits({ kept: { limits, failed, change } }: { kept: LimitsKept & { limits: CrewLimits } }): ReactElement {
  const heading = useId();
  const { crewmates, summaryPoint, taskCostLimit, leadCostLimit } = limits;
  const why = (of: keyof CrewLimits): string | undefined => (failed?.of === of ? `It was not changed: ${failed.why}` : undefined);
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2 id={heading}>Limits</h2>
      <p className={crew.hint}>For all groups. At its cost limit a task stops at a safe point, and a card asks you whether to go on. Costs are estimates at list prices.</p>
      <div className={crew.block}>
        <Places saved={crewmates} failed={why("crewmates")} onChange={(value) => change("crewmates", value)} />
        <Cost name={COST} about="Each task has a limit of its own, its review and its programs included." saved={taskCostLimit} failed={why("taskCostLimit")} onChange={(value) => change("taskCostLimit", value)} />
        <Cost name={LEAD_COST} about="For the lead and its whole crew together. Each crewmate’s own limit holds too." saved={leadCostLimit} failed={why("leadCostLimit")} onChange={(value) => change("leadCostLimit", value)} />
        <Row long name={SUMMARY} about="The agent then goes on from the summary. Sooner costs less, later forgets less." bad={why("summaryPoint")}>
          <Select
            label={SUMMARY}
            value={String(summaryPoint)}
            name={String(summaryPoint)}
            options={summaryChoices(summaryPoint)}
            onChange={(id) => {
              const point = summaryPointOf(id);
              if (point !== undefined) change("summaryPoint", point);
            }}
          />
        </Row>
      </div>
    </section>
  );
}

type RowProps = {
  name: string;
  about: string;
  /** Its control has a line of its own on a narrow page. */
  long?: boolean;
  /** Why the last change did nothing. */
  bad: string | undefined;
  children: ReactNode;
};

const Row = ({ name, about, long, bad, children }: RowProps): ReactElement => (
  <div className={styles.limit} data-long={long || undefined}>
    <div>
      <b>{name}</b>
      <div className={crew.faint}>{about}</div>
    </div>
    {children}
    {bad !== undefined && (
      <p role="alert" className={styles.bad}>
        {bad}
      </p>
    )}
  </div>
);

type PlacesProps = { saved: number; failed: string | undefined; onChange: (value: number) => void };

/** How many agents work at once: a number to type, with a button for one less and one more. What is no such number changes nothing. */
function Places({ saved, failed, onChange }: PlacesProps): ReactElement {
  /** The field's words from when it was typed in until they are saved or dropped. */
  const [typed, setTyped] = useState<string>();
  const [wrong, setWrong] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  /** What a step goes on from. */
  const from = (typed === undefined ? undefined : countOf(typed)) ?? saved;
  const drop = (): void => {
    setTyped(undefined);
    setWrong(false);
  };
  const save = (value: number): void => {
    drop();
    if (value !== saved) onChange(value);
  };
  const step = (by: 1 | -1): void => {
    save(Math.min(MOST_CREWMATES, Math.max(1, from + by)));
  };
  const done = (): void => {
    if (typed === undefined) return;
    if (typed.trim() === "" || typed.trim() === String(saved)) return drop();
    const count = countOf(typed);
    if (count === undefined) setWrong(true);
    else save(count);
  };
  /** A press leaves the keyboard in the field, whose arrows do the same. */
  const toField = (event: MouseEvent): void => {
    event.preventDefault();
    field.current?.focus();
  };
  return (
    <Row name={PLACES} about="Team leads, specialists and crewmates; Group Leaders don’t count. The next one waits for a free place." bad={wrong ? `This is no whole number from 1 to ${MOST_CREWMATES}. ${saved} still ${saved === 1 ? "holds" : "hold"}.` : failed}>
      <div className={styles.count} data-wrong={wrong || undefined} {...PRESSED_IN_A_ROW}>
        <button type="button" tabIndex={-1} aria-label="One less" title="One less" disabled={from <= 1} onMouseDown={toField} onClick={() => step(-1)}>
          <MinusIcon />
        </button>
        <input
          ref={field}
          type="text"
          role="spinbutton"
          inputMode="numeric"
          autoComplete="off"
          aria-label={PLACES}
          aria-valuemin={1}
          aria-valuemax={saved > MOST_CREWMATES ? undefined : MOST_CREWMATES}
          aria-valuenow={from}
          aria-invalid={wrong || undefined}
          value={typed ?? String(saved)}
          onChange={({ target }) => {
            setTyped(target.value);
            setWrong(false);
          }}
          onBlur={done}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") done();
            else if (event.key === "Escape") drop();
            else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              step(event.key === "ArrowUp" ? 1 : -1);
            }
          }}
        />
        <button type="button" tabIndex={-1} aria-label="One more" title="One more" disabled={from >= MOST_CREWMATES} onMouseDown={toField} onClick={() => step(1)}>
          <PlusIcon />
        </button>
      </div>
    </Row>
  );
}

type CostProps = { name: string; about: string; saved: CrewLimits["taskCostLimit"]; failed: string | undefined; onChange: (value: CrewLimits["taskCostLimit"]) => void };

/** A cost limit: a list, and beside it the field for an amount of one's own. What is no amount changes nothing. */
function Cost({ name, about, saved, failed, onChange }: CostProps): ReactElement {
  /** The field's words from when it was opened or typed in until they are saved or dropped. */
  const [typed, setTyped] = useState<string>();
  const [wrong, setWrong] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const opened = useRef(false);
  const isOwn = typed !== undefined || costChoice(saved) === OWN_AMOUNT;
  useEffect(() => {
    if (!isOwn || !opened.current) return;
    opened.current = false;
    field.current?.select();
  }, [isOwn]);
  const drop = (): void => {
    setTyped(undefined);
    setWrong(false);
  };
  const done = (): void => {
    if (typed === undefined) return;
    const amount = amountOf(typed);
    if (amount === undefined && typed.trim() !== "") return setWrong(true);
    drop();
    if (amount !== undefined && amount !== saved) onChange(amount);
  };
  return (
    <Row long={isOwn} name={name} about={about} bad={wrong ? `This is no amount in dollars, such as 75 or 12.50. ${costWords(saved)} still holds.` : failed}>
      <div className={styles.cost}>
        <Select
          label={name}
          value={isOwn ? OWN_AMOUNT : costChoice(saved)}
          name={costWords(saved)}
          options={[...COST_CHOICES]}
          onChange={(id) => {
            if (id === OWN_AMOUNT) {
              opened.current = true;
              setTyped(saved === "none" ? "" : amountText(saved));
              return;
            }
            drop();
            onChange(id === "none" ? "none" : Number(id));
          }}
        />
        {isOwn && (
          <label className={styles.amount} data-wrong={wrong || undefined}>
            <span aria-hidden="true">$</span>
            <input
              ref={field}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="Own amount in dollars"
              aria-invalid={wrong || undefined}
              value={typed ?? (saved === "none" ? "" : amountText(saved))}
              onChange={({ target }) => {
                setTyped(target.value);
                setWrong(false);
              }}
              onBlur={done}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") done();
                else if (event.key === "Escape") drop();
              }}
            />
          </label>
        )}
      </div>
    </Row>
  );
}
