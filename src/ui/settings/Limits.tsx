import { type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { amountOf, amountText, type CrewLimits } from "../../engine/limits";
import crew from "./Crewmates.module.css";
import { COST_CHOICES, costChoice, costWords, crewmatesChoices, OWN_AMOUNT, summaryChoices, summaryPointOf } from "./limitChoices";
import styles from "./Limits.module.css";
import { Select } from "./Select";
import page from "./SettingsPage.module.css";
import type { LimitsKept } from "./useLimits";

const PLACES = "Agents at work at once";
const COST = "Cost of a crewmate’s task";
const SUMMARY = "Sum up a long conversation";

/** The limits of a crew in its own sessions, one choice for all groups. */
export function Limits({ kept: { limits, failed, change } }: { kept: LimitsKept & { limits: CrewLimits } }): ReactElement {
  const heading = useId();
  const { crewmates, summaryPoint, taskCostLimit } = limits;
  const why = (of: keyof CrewLimits): string | undefined => (failed?.of === of ? `It was not changed: ${failed.why}` : undefined);
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2 id={heading}>Limits</h2>
      <p className={crew.hint}>For all groups. At its cost limit a task stops at a safe point, and a card asks you whether to go on. Costs are estimates at list prices.</p>
      <div className={crew.block}>
        <Row name={PLACES} about="Crewmates; first mates don’t count. The next one waits for a free place." bad={why("crewmates")}>
          <Select label={PLACES} value={String(crewmates)} name={String(crewmates)} options={crewmatesChoices(crewmates)} onChange={(id) => change("crewmates", Number(id))} />
        </Row>
        <Cost saved={taskCostLimit} failed={why("taskCostLimit")} onChange={(value) => change("taskCostLimit", value)} />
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

type CostProps = { saved: CrewLimits["taskCostLimit"]; failed: string | undefined; onChange: (value: CrewLimits["taskCostLimit"]) => void };

/** The cost limit: a list, and beside it the field for an amount of one's own. What is no amount changes nothing. */
function Cost({ saved, failed, onChange }: CostProps): ReactElement {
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
    <Row long={isOwn} name={COST} about="Each task has a limit of its own, its review included." bad={wrong ? `This is no amount in dollars, such as 75 or 12.50. ${costWords(saved)} still holds.` : failed}>
      <div className={styles.cost}>
        <Select
          label={COST}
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
