// One unit on the stage: a crewmate or a specialist, and a team lead, whose box has a second button that folds and unfolds
// its crew.

import type { FocusEvent, MouseEvent, PointerEvent, ReactElement } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { CrewIcon } from "../core/icons";
import { type CrewState, isBusy, partsOf, STATES } from "./crewState";
import { Face } from "./Face";
import { type Box, cardsUnder, hasTeamIcon, type Size } from "./mapLayout";
import { Pips, RoleTag } from "./Measures";
import styles from "./Stage.module.css";
import type { Crewmate } from "./useCrew";
import { planWords, roleWords } from "./words";

/** What opens the summary of a unit and puts it away. */
export type Resting = {
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
  "aria-describedby": string | undefined;
};
type UnitProps = { crewmate: Crewmate; size: Size; resting: Resting; onOpen: () => void };

const lower = (words: string): string => words.replace(/^./, (first) => first.toLowerCase());
const roleOf = ({ task, lead }: Crewmate): string | undefined => {
  if (task.specialist === undefined && !lead) return undefined;
  const role = task.specialist === undefined ? "Crewmate" : roleWords(task.specialist);
  return lead ? `${role} of team lead ${lead.key}` : role;
};
/** Its program is what it does. */
export const programsOf = ({ task, state }: Crewmate): NonNullable<Crewmate["task"]["programs"]> => (state === "program" ? (task.programs ?? []) : []);

export function CrewmateUnit({ crewmate, size, resting, onOpen }: UnitProps): ReactElement {
  const { task, project, state, now, lead } = crewmate;
  const { specialist } = task;
  const programs = programsOf(crewmate);
  const { parts, done } = partsOf(programs);
  const tag = specialist !== undefined && <RoleTag specialist={specialist} />;
  const pips = programs.length > 0 && <Pips done={done} of={parts} />;
  const title = <span className={styles.title}>{withoutCodeMarks(task.title)}</span>;
  return (
    <button type="button" className={styles.crewmate} data-dashed={STATES[state].dashed} aria-label={[withoutCodeMarks(task.title), roleOf(crewmate), project.name, STATES[state].label].filter((words) => words !== undefined).join(", ")} {...resting} onClick={onOpen}>
      <SizedFace state={state} project={project} size={size} />
      {size === "small" && (
        <span className={styles.oneLine}>
          {tag}
          {title}
          {pips}
        </span>
      )}
      {size === "full" && (
        <span className={styles.lines}>
          {title}
          <span className={styles.now}>
            {tag}
            {pips}
            {/* In a crew the project is its lead's, and a tag or a program leaves it no room. */}
            <span>{specialist !== undefined || lead || programs.length > 0 ? now : `${project.name} · ${now}`}</span>
          </span>
        </span>
      )}
    </button>
  );
}

export function LeadUnit({ crewmate, crew, size, box, open, resting, onOpen, onFold }: UnitProps & { /** How many are in its crew. */ crew: number; box: Box; open: boolean; onFold: () => void }): ReactElement {
  const { task, project, state, now } = crewmate;
  const { plan } = task;
  const isOpen = open && crew > 0;
  const press = ({ metaKey, ctrlKey }: MouseEvent) => (metaKey || ctrlKey ? onFold() : onOpen());
  return (
    <div className={styles.lead} data-under={isOpen ? 0 : cardsUnder(crew)} data-upright={box.upright}>
      <button type="button" className={styles.leadMain} aria-label={[withoutCodeMarks(task.title), "team lead", project.name, STATES[state].label, planWords(plan)].join(", ")} {...resting} onClick={press}>
        <SizedFace state={state} project={project} size={size} />
        {size === "icons" ? (
          <span className={styles.short}>{plan && `${plan.done}/${plan.of}`}</span>
        ) : (
          <span className={styles.lines}>
            <span className={styles.title}>{withoutCodeMarks(task.title)}</span>
            {size === "full" && (
              <span className={styles.now}>
                <span>
                  {plan && `${plan.done} of ${plan.of} · `}
                  {isBusy(state) ? now : lower(STATES[state].label)}
                </span>
              </span>
            )}
          </span>
        )}
      </button>
      {crew > 0 && (
        <button type="button" className={styles.team} aria-expanded={isOpen} aria-label={`${isOpen ? "Fold" : "Unfold"} the crew of ${crew}`} title={`${isOpen ? "Fold" : "Unfold"} its crew (⌘-click on the team lead)`} onClick={onFold}>
          {hasTeamIcon(size, box.w, isOpen) && <CrewIcon size={size === "small" ? 14 : 16} />}
          {crew}
          <svg className={styles.chevron} width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 2.5 4 5.5 7 2.5" />
          </svg>
        </button>
      )}
    </div>
  );
}

function SizedFace({ state, project, size }: { state: CrewState; project: Crewmate["project"]; size: Size }): ReactElement {
  return (
    <span className={styles.sign} data-small={size === "small" || undefined}>
      <Face state={state} project={project} />
    </span>
  );
}
