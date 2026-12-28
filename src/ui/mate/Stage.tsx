// The middle of the screen: the Group Leader with its crewmates around it. A crewmate has no button: resting the pointer
// or the keyboard on it shows a summary, a press opens its task.

import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { CodeText } from "../core/CodeText";
import { WheelIcon } from "../core/icons";
import { Menu } from "../core/Menu";
import { modelName } from "../../tasks/modelTexts";
import { Difficulty } from "./Difficulty";
import { Face, StateWords } from "./Face";
import { STATES } from "./crewState";
import { ringOf } from "./ring";
import styles from "./Stage.module.css";
import type { Crewmate } from "./useCrew";

/** A narrow screen has narrower faces, nearer the Group Leader. */
const NARROW = 1060;
const FACES = { wide: { width: 236, reach: 0.35 }, narrow: { width: 178, reach: 0.33 } };

/** How long the pointer rests on a crewmate before its summary shows. */
const REST_MS = 280;
/** Under its button. */
const MENU_GAP = 4;
const SUMMARY = { id: "crewmate-summary", width: 280, gap: 12, edge: 8 };

export type StageProps = {
  crewmates: readonly Crewmate[];
  /** What the Group Leader does now, in a few words. */
  doing: string;
  /** The width of the whole screen. */
  screen: number;
  /** Popups stand over it. */
  covered: boolean;
  /** Shows the Group Leader's terminal; undefined while it has none open. */
  onOpenMate: (() => void) | undefined;
  onOpen: (crewmate: Crewmate) => void;
  onOpenPast: () => void;
  onStartFresh: () => void;
};

export function Stage({ crewmates, doing, screen, covered, onOpenMate, onOpen, onOpenPast, onStartFresh }: StageProps): ReactElement {
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const box = stage.current;
    if (!box) return;
    const measure = () => box.clientHeight > 0 && setRoom({ width: box.clientWidth, height: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const face = screen < NARROW ? FACES.narrow : FACES.wide;
  const ring = ringOf(crewmates.length, room, face);
  const { shown, rest, leave } = useSummary();
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const summed = covered ? undefined : crewmates.find(({ task }) => task.id === shown?.id);

  return (
    <div ref={stage} className={styles.stage} inert={covered} onScroll={leave}>
      <div className={styles.ring} style={{ height: ring.height }}>
        <svg className={styles.orbit} aria-hidden="true">
          <ellipse cx="50%" cy="50%" rx="36%" ry="37%" />
        </svg>
        <div className={styles.mate}>
          <button type="button" className={styles.wheel} disabled={!onOpenMate} aria-label="Open the Group Leader’s conversation" title={onOpenMate && "Open the conversation"} onClick={onOpenMate}>
            <WheelIcon size={44} />
          </button>
          <span className={styles.name}>
            <strong>Group Leader</strong>
            <button
              type="button"
              className={styles.more}
              aria-label="Group Leader actions"
              aria-haspopup="menu"
              aria-expanded={menu !== undefined}
              onClick={({ currentTarget }) => {
                const { left, bottom } = currentTarget.getBoundingClientRect();
                setMenu({ x: left, y: bottom + MENU_GAP });
              }}
            >
              ⋯
            </button>
          </span>
          <span className={styles.doing}>{doing}</span>
        </div>
        <ul className={styles.crew} aria-label="Crew">
          {crewmates.map((crewmate, at) => {
            const { task, project, state, now } = crewmate;
            const { x = 0, y = 0 } = ring.places[at] ?? {};
            return (
              <li key={task.id} style={{ left: x, top: y, width: face.width }}>
                <button
                  type="button"
                  className={styles.crewmate}
                  data-dashed={STATES[state].dashed}
                  aria-label={`${withoutCodeMarks(task.title)}, ${project.name}, ${STATES[state].label}`}
                  aria-describedby={summed?.task.id === task.id ? SUMMARY.id : undefined}
                  onPointerEnter={({ currentTarget }) => rest(task.id, currentTarget)}
                  onPointerLeave={leave}
                  onFocus={({ currentTarget }) => currentTarget.matches(":focus-visible") && rest(task.id, currentTarget)}
                  onBlur={leave}
                  onClick={() => {
                    leave();
                    onOpen(crewmate);
                  }}
                >
                  <Face state={state} project={project} />
                  <span className={styles.lines}>
                    <span className={styles.title}>{withoutCodeMarks(task.title)}</span>
                    <span className={styles.now}>
                      {project.name} · {now}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {menu && (
        <Menu
          at={menu}
          label="Group Leader actions"
          items={[
            { label: "Past conversations", run: onOpenPast },
            { label: "Start fresh", note: "A new, clean conversation. The crew keeps working.", run: onStartFresh },
          ]}
          onClose={() => setMenu(undefined)}
        />
      )}
      {summed && shown && <Summary crewmate={summed} beside={shown.box} />}
    </div>
  );
}

type Rested = { id: string; box: DOMRect };

/** The crewmate the pointer or the keyboard rests on. Esc puts its summary away. */
function useSummary() {
  const [shown, setShown] = useState<Rested>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = () => {
    clearTimeout(timer.current);
    setShown(undefined);
  };
  const rest = (id: string, element: HTMLElement) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (element.isConnected) setShown({ id, box: element.getBoundingClientRect() });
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

/** At the crewmate's right, or its left where there is no room, level with its middle. */
function Summary({ crewmate: { task, project, state, now }, beside }: { crewmate: Crewmate; beside: DOMRect }): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(beside.top);
  useLayoutEffect(() => {
    const height = box.current?.offsetHeight ?? 0;
    setTop(Math.max(SUMMARY.edge, Math.min(beside.top + beside.height / 2 - height / 2, window.innerHeight - height - SUMMARY.edge)));
  }, [beside, now, state]);
  const right = beside.right + SUMMARY.gap;
  const left = right + SUMMARY.width < window.innerWidth - SUMMARY.edge ? right : beside.left - SUMMARY.gap - SUMMARY.width;
  return (
    <div ref={box} id={SUMMARY.id} className={styles.summary} role="tooltip" style={{ left, top, width: SUMMARY.width }}>
      <div className={styles.key}>
        <b>{task.key}</b>
        <StateWords state={state} />
      </div>
      <dl>
        <dt>Task</dt>
        <dd>
          <CodeText>{task.title}</CodeText>
        </dd>
        <dt>Project</dt>
        <dd>{project.name}</dd>
        <dt>Now</dt>
        <dd className={styles.clamped}>{now}</dd>
      </dl>
      <hr />
      <dl>
        <dt>Model</dt>
        <dd>{task.model === undefined ? "The agent’s own" : modelName(task.model)}</dd>
        <dt>Difficulty</dt>
        <dd>
          <Difficulty level={task.level} />
        </dd>
      </dl>
    </div>
  );
}
