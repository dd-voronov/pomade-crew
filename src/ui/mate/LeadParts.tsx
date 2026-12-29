// What a team lead's popup has beside a crewmate's: its plan, team and cost in figures, and its crew, each a way to its own
// popup. And the programs that run for anybody.

import type { ReactElement } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { CrewMember, TaskProgram } from "../../tasks/onScreen";
import { CodeText } from "../core/CodeText";
import { type CrewState, isBusy, programWords, STATES } from "./crewState";
import { Face } from "./Face";
import styles from "./LeadParts.module.css";
import { Bar, Pips, RoleTag } from "./Measures";
import type { Crewmate, CrewProject } from "./useCrew";
import { dollarWords, exactDollars, roleWords } from "./words";

export function LeadFigures({ task: { plan, cost }, crew }: { task: Crewmate["task"]; crew: readonly Crewmate[] }): ReactElement {
  return (
    <dl className={styles.figures}>
      <div>
        <dt>Plan</dt>
        <dd>{plan ? `${plan.done} of ${plan.of} done` : "Not yet"}</dd>
        {plan && <Pips {...plan} wide />}
      </div>
      <div>
        <dt>Team</dt>
        <dd>{crew.length === 0 ? "Nobody now" : `${crew.filter(({ state }) => isBusy(state)).length} of ${crew.length} at work`}</dd>
        <span className={styles.dots} aria-hidden="true">
          {crew.map(({ task, state }) => (
            <i key={task.id} data-colour={STATES[state].colour} />
          ))}
        </span>
      </div>
      <div>
        <dt>Cost</dt>
        <dd>
          {cost ? exactDollars(cost.totalUsd) : "–"}
          {cost && <small>{cost.limitUsd === null ? ", no limit" : ` of ${dollarWords(cost.limitUsd)}`}</small>}
        </dd>
        {cost && cost.limitUsd !== null && <Bar share={cost.totalUsd / cost.limitUsd} />}
      </div>
    </dl>
  );
}

const lower = (words: string): string => words.replace(/^./, (first) => first.toLowerCase());
const doingOf = ({ state, now, task }: Crewmate): string => (task.programs?.length && isBusy(state) ? programWords(task.programs) : state === "working" ? now : lower(STATES[state].label));

type CrewListProps = {
  /** The open crew. */
  crew: readonly Crewmate[];
  /** Those whose task is closed, in the order they started. */
  finished: readonly CrewMember[];
  /** Where the lead works, and so its whole crew. */
  project: CrewProject;
  /** The lead's own state. */
  state: CrewState;
  onOpen: (taskId: string) => void;
};

export function CrewList({ crew, finished, project, state, onOpen }: CrewListProps): ReactElement {
  return (
    <>
      <h2>Crew</h2>
      {crew.length > 0 ? (
        <ul className={styles.crew}>
          {crew.map((each) => {
            const { id, key, title, specialist, plan } = each.task;
            return <Member key={id} id={id} taskKey={key} title={title} specialist={specialist} state={each.state} line={doingOf(each)} plan={plan} project={each.project} onOpen={onOpen} />;
          })}
        </ul>
      ) : (
        <p className={styles.faint}>{state === "test" ? "Nobody now: the work of its crew is merged." : finished.length > 0 ? "Nobody now." : "Nobody yet. It starts its crew once you have agreed on the plan."}</p>
      )}
      {finished.length > 0 && (
        <details className={styles.finished}>
          <summary>{finished.length} finished</summary>
          <ul className={styles.crew} aria-label="Finished">
            {finished.map(({ id, key, title, state: ended, plan }) => {
              const closed = ended === "dropped" ? "dropped" : "done";
              return <Member key={id} id={id} taskKey={key} title={title} specialist={undefined} state={closed} line={closed} plan={plan} project={project} onOpen={onOpen} />;
            })}
          </ul>
        </details>
      )}
    </>
  );
}

type MemberProps = { id: string; taskKey: string; title: string; specialist: string | undefined; state: CrewState; line: string; plan: CrewMember["plan"]; project: CrewProject; onOpen: (taskId: string) => void };

function Member({ id, taskKey, title, specialist, state, line, plan, project, onOpen }: MemberProps): ReactElement {
  const steps = plan && `${plan.done} of ${plan.of} steps done`;
  return (
    <li>
      <button type="button" title={steps} aria-label={[withoutCodeMarks(title), specialist === undefined ? "Crewmate" : roleWords(specialist), STATES[state].label, steps].filter((part) => part !== undefined).join(", ")} onClick={() => onOpen(id)}>
        <Face state={state} project={project} />
        <span>
          <b>
            <CodeText>{title}</CodeText>
          </b>
          <small>
            {specialist !== undefined && <RoleTag specialist={specialist} />}
            <span>
              <em>{taskKey}</em> · {line}
            </span>
          </small>
        </span>
        <i aria-hidden="true">›</i>
      </button>
    </li>
  );
}

/** Each by its name and how many of its parts are done; it may file more. */
export function Programs({ programs }: { programs: readonly TaskProgram[] }): ReactElement {
  return (
    <>
      <h2>{programs.length === 1 ? "Program" : "Programs"}</h2>
      <ul className={styles.programs}>
        {programs.map(({ id, name, parts, done }) => (
          <li key={id}>
            <b>
              <CodeText>{name}</CodeText>
            </b>
            <span>{parts === 0 ? "just started" : `${done} of ${parts} done`}</span>
            <Pips done={done} of={parts} />
          </li>
        ))}
      </ul>
    </>
  );
}
