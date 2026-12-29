// The summary of the unit the pointer or the keyboard rests on. Esc puts it away.

import { type ReactElement, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { effortName, modelName } from "../../tasks/modelTexts";
import { CodeText } from "../core/CodeText";
import { isBusy, partsOf } from "./crewState";
import { Difficulty } from "./Difficulty";
import { StateWords } from "./Face";
import { Bar, Pips } from "./Measures";
import styles from "./Stage.module.css";
import { programsOf } from "./StageUnits";
import type { Crewmate } from "./useCrew";
import { dollarWords, fullModelName, planWords, roleWords } from "./words";

/** How long the pointer rests on a unit before its summary shows. */
const REST_MS = 280;
export const SUMMARY_ID = "crewmate-summary";
const SUMMARY = { width: 280, gap: 12, under: 6, edge: 8 };

type Rested = { id: string; box: DOMRect };

export function useSummary() {
  const [shown, setShown] = useState<Rested>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = () => {
    clearTimeout(timer.current);
    setShown(undefined);
  };
  const rest = (id: string, element: HTMLElement) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (element.isConnected) setShown({ id, box: (element.closest("li") ?? element).getBoundingClientRect() });
    }, REST_MS);
  };
  useEffect(() => {
    const press = ({ key }: KeyboardEvent) => {
      if (key === "Escape") setShown(undefined);
    };
    window.addEventListener("keydown", press);
    return () => {
      window.removeEventListener("keydown", press);
      clearTimeout(timer.current);
    };
  }, []);
  return { shown, rest, leave };
}

/** `crew`: of a team lead. At the unit's right, or its left, level with its middle; under or over it where no side has room. */
export function Summary({ crewmate, crew, beside }: { crewmate: Crewmate; crew: readonly Crewmate[]; beside: DOMRect }): ReactElement {
  const { task, project, state, now, lead } = crewmate;
  const { edge, gap, under, width } = SUMMARY;
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(beside.top);
  const [right, left] = [beside.right + gap, beside.left - gap - width];
  const side = right + width < window.innerWidth - edge ? right : left > edge ? left : undefined;
  useLayoutEffect(() => {
    const height = box.current?.offsetHeight ?? 0;
    const most = window.innerHeight - height - edge;
    if (side !== undefined) return setTop(Math.max(edge, Math.min(beside.top + beside.height / 2 - height / 2, most)));
    const below = beside.bottom + under;
    setTop(below <= most ? below : Math.max(edge, beside.top - under - height));
  }, [beside, now, state, side, edge, under]);
  const programs = programsOf(crewmate);
  const isSingle = !lead && task.specialist === undefined && programs.length === 0;
  return (
    <div ref={box} id={SUMMARY_ID} className={styles.summary} role="tooltip" style={{ left: side ?? Math.max(edge, Math.min(beside.left, window.innerWidth - width - edge)), top, width }}>
      <div className={styles.key}>
        <b>{task.key}</b>
        <StateWords state={state} />
      </div>
      <dl>
        <Row name="Task">
          <CodeText>{task.title}</CodeText>
        </Row>
        {task.specialist !== undefined && <Row name="Role">{roleWords(task.specialist)}</Row>}
        <Row name="Project">{project.name}</Row>
        {programs.length === 0 && (
          <Row name="Now">
            <span className={styles.clamped}>{now}</span>
          </Row>
        )}
      </dl>
      <hr />
      {task.role === "lead" ? (
        <LeadRows task={task} crew={crew} />
      ) : (
        <dl>
          {programs.length > 0 && (
            <Row name="Program">
              <span className={styles.measure}>
                {now}
                <Pips done={partsOf(programs).done} of={partsOf(programs).parts} />
              </span>
            </Row>
          )}
          {lead && (
            <Row name="Team lead">
              <CodeText>{lead.title}</CodeText>
            </Row>
          )}
          <Row name="Model">
            {task.model === undefined ? "The agent’s own" : fullModelName(modelName(task.model))}
            {!isSingle && task.effort !== undefined && `, ${effortName(task.effort).toLowerCase()} effort`}
          </Row>
          {isSingle && (
            <Row name="Difficulty">
              <Difficulty level={task.level} />
            </Row>
          )}
        </dl>
      )}
      {crew.length > 0 && <p className={styles.tip}>⌘-click folds and unfolds its crew</p>}
    </div>
  );
}

function LeadRows({ task: { plan, cost }, crew }: { task: Crewmate["task"]; crew: readonly Crewmate[] }): ReactElement {
  return (
    <dl>
      <Row name="Plan">
        <span className={styles.measure}>
          {planWords(plan)}
          {plan && <Pips {...plan} />}
        </span>
      </Row>
      <Row name="Team">{teamWords(crew)}</Row>
      {cost && (
        <Row name="Cost">
          <span className={styles.measure}>
            {dollarWords(cost.totalUsd)}
            {cost.limitUsd === null ? ", no limit" : ` of ${dollarWords(cost.limitUsd)}`}
            {cost.limitUsd !== null && <Bar share={cost.totalUsd / cost.limitUsd} />}
          </span>
        </Row>
      )}
    </dl>
  );
}

const teamWords = (crew: readonly Crewmate[]): string => (crew.length === 0 ? "Nobody now" : `${crew.filter(({ state }) => isBusy(state)).length} of ${crew.length} at work`);

const Row = ({ name, children }: { name: string; children: ReactNode }): ReactElement => (
  <>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </>
);
