// The middle of the screen: the Group Leader with its crew around it. A crew without a team lead stands evenly around it
// (`ring.ts`); one with a lead is a map, where leads fold and unfold and everybody has three sizes (`mapLayout.ts`).
// Resting the pointer or the keyboard on one shows a summary, a press opens its task.

import { type CSSProperties, type ReactElement, type RefObject, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { WheelIcon } from "../core/icons";
import { Menu, type MenuItem } from "../core/Menu";
import { partsOf } from "./crewState";
import { type MapItem, type MapUnit, NARROW, placeAll, type Room } from "./mapLayout";
import { ringOf } from "./ring";
import { SizeControl, usePinch } from "./SizeControl";
import styles from "./Stage.module.css";
import { Summary, SUMMARY_ID, useSummary } from "./StageSummary";
import { CrewmateUnit, LeadUnit, programsOf, type Resting } from "./StageUnits";
import { textWidth } from "./textWidth";
import { type Crewmate, crewOf, unitsOf } from "./useCrew";
import { type MapView, shownAt, stepSize } from "./useMapView";
import { roleWords } from "./words";

/** The width of one on the ring, and how far it stands from the Group Leader. */
const FACES = { wide: { width: 236, reach: 0.35 }, narrow: { width: 178, reach: 0.33 } };
/** Under its button. */
const MENU_GAP = 4;
/** The strip under the map for the control of the size, so that it covers nobody. */
const STRIP = 38;

export type StageProps = {
  crewmates: readonly Crewmate[];
  view: MapView;
  /** What the Group Leader does now, in a few words. */
  doing: string;
  /** The width of the whole screen. */
  screen: number;
  /** Popups stand over it. */
  covered: boolean;
  /** Shows the Group Leader's terminal; undefined while it has none open. */
  onOpenMate: (() => void) | undefined;
  /** One of a lead's crew names it in `lead`. */
  onOpen: (crewmate: Crewmate) => void;
  onOpenPast: () => void;
  onStartFresh: () => void;
  onTell: (words: string) => void;
};

/** The room the tag of a role and a program's steps take beside a title in the small size. */
const extraOf = (crewmate: Crewmate): number => {
  const { specialist } = crewmate.task;
  const { parts } = partsOf(programsOf(crewmate));
  return (specialist === undefined ? 0 : roleWords(specialist).length * 6 + 18) + (parts === 0 ? 0 : Math.min(parts, 8) * 6 + 6);
};
const itemOf = (crewmate: Crewmate): MapItem => ({ id: crewmate.task.id, title: withoutCodeMarks(crewmate.task.title), extra: extraOf(crewmate) });

export function Stage({ crewmates, view, doing, screen, covered, onOpenMate, onOpen, onOpenPast, onStartFresh, onTell }: StageProps): ReactElement {
  const stage = useRef<HTMLDivElement>(null);
  const room = useRoom(stage);
  const { unfolded, fold, chosen, choose } = view;
  const units = useMemo(() => unitsOf(crewmates).map((crewmate) => ({ crewmate, crew: crewOf(crewmates, crewmate.task.id) })), [crewmates]);
  const isMap = units.some(({ crewmate }) => crewmate.task.role === "lead");
  const map = useMemo(() => {
    if (!isMap || room.width === 0) return undefined;
    const placed = units.map(({ crewmate, crew }): MapUnit => ({ ...itemOf(crewmate), lead: crewmate.task.role === "lead", open: unfolded.has(crewmate.task.id), crew: crew.map(itemOf) }));
    return shownAt(chosen, (size, bare) => placeAll(placed, { width: room.width, height: room.height - (bare ? 0 : STRIP) }, screen, size, textWidth));
  }, [isMap, room, units, unfolded, chosen, screen]);
  const step = (by: 1 | -1): void => {
    const next = map && stepSize(map, by);
    if (next) choose(next.choose);
  };
  usePinch(stage, isMap, step);

  const face = screen < NARROW ? FACES.narrow : FACES.wide;
  const ring = isMap ? undefined : ringOf(units.length, room, face);
  const bottom = map && !map.bare ? STRIP : 0;
  const height = map?.placed.height ?? ring?.height ?? room.height;
  const { more, look } = useMore(stage, isMap, `${height}/${room.height}/${bottom}`);
  const { shown, rest, leave } = useSummary();
  /** The lead whose lines are lit. */
  const [lit, setLit] = useState<string>();
  const [menu, setMenu] = useState<{ x: number; y: number }>();

  const isOpen = ({ crewmate, crew }: (typeof units)[number]): boolean => crew.length > 0 && unfolded.has(crewmate.task.id);
  const everybody = units.flatMap((unit) => [unit, ...(isOpen(unit) ? unit.crew.map((crewmate) => ({ crewmate, crew: [] })) : [])]);
  const summed = covered ? undefined : everybody.find(({ crewmate }) => crewmate.task.id === shown?.id);
  const leads = units.filter(({ crew }) => crew.length > 0);
  const allOpen = leads.every(isOpen);
  const items: MenuItem[] = [
    ...(map && map.size !== "icons" ? [{ label: "Make the crew smaller", run: () => step(-1) }] : []),
    ...(map && map.size !== "full" ? [{ label: "Make the crew larger", run: () => step(1) }] : []),
    ...(leads.length > 0 ? [{ label: allOpen ? "Fold all team leads" : "Unfold all team leads", run: () => fold(leads.map(({ crewmate }) => crewmate.task.id), !allOpen) }] : []),
    { label: "Past conversations", run: onOpenPast },
    { label: "Start fresh", note: "A new, clean conversation. The crew keeps working.", run: onStartFresh },
  ];

  const mate = map?.placed.mate;
  const placeOf = (id: string, at: number): CSSProperties | undefined => {
    if (ring) return { left: ring.places[at]?.x ?? 0, top: ring.places[at]?.y ?? 0, width: face.width };
    const box = map?.placed.boxes.get(id);
    return box && { left: box.x, top: box.y, width: box.w, height: box.h, "--lines": box.lines } as CSSProperties;
  };
  return (
    <>
      <div
        ref={stage}
        className={styles.stage}
        data-map={isMap || undefined}
        data-size={map?.size}
        style={{ bottom }}
        inert={covered}
        onScroll={() => {
          leave();
          look();
        }}
      >
        <div className={styles.ring} style={{ height }}>
          <svg className={styles.orbit} aria-hidden="true">
            {(ring || map?.placed.ellipse) && <ellipse cx="50%" cy="50%" rx="36%" ry="37%" />}
            {map?.placed.lines.map(({ id, from, lead, d }) => <path key={id} data-from={from} data-lit={(from === "lead" && lead === lit) || undefined} d={d} />)}
          </svg>
          <div className={styles.mate} data-as={mate?.as} style={mate && { left: mate.x, top: mate.y }}>
            <button type="button" className={styles.wheel} disabled={!onOpenMate} aria-label="Open the Group Leader’s conversation" title={onOpenMate && "Open the conversation"} onClick={onOpenMate}>
              <WheelIcon size={mate?.as === "row" ? 24 : 44} />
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
            {everybody.map((unit, at) => {
              const { crewmate, crew } = unit;
              const { id, key, role } = crewmate.task;
              const place = placeOf(id, at);
              const box = map?.placed.boxes.get(id);
              if (!place) return null;
              const ofLead = crewmate.lead?.id ?? id;
              const resting: Resting = {
                onPointerEnter: ({ currentTarget }) => rest(id, currentTarget),
                onPointerLeave: leave,
                onFocus: ({ currentTarget }) => currentTarget.matches(":focus-visible") && rest(id, currentTarget),
                onBlur: leave,
                "aria-describedby": summed?.crewmate.task.id === id ? SUMMARY_ID : undefined,
              };
              const drawn = {
                crewmate,
                size: map?.size ?? "full",
                resting,
                onOpen: () => {
                  leave();
                  onOpen(crewmate);
                },
              };
              return (
                <li key={id} style={place} onPointerEnter={() => setLit(ofLead)} onPointerLeave={() => setLit(undefined)} onFocus={() => setLit(ofLead)} onBlur={() => setLit(undefined)}>
                  {role === "lead" && box ? (
                    <LeadUnit
                      {...drawn}
                      crew={crew.length}
                      box={box}
                      open={unfolded.has(id)}
                      onFold={() => {
                        leave();
                        if (crew.length === 0) onTell(`${key} has nobody in its crew now`);
                        else fold([id], !unfolded.has(id));
                      }}
                    />
                  ) : (
                    <CrewmateUnit {...drawn} />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        {menu && <Menu at={menu} label="Group Leader actions" items={items} onClose={() => setMenu(undefined)} />}
        {summed && shown && <Summary crewmate={summed.crewmate} crew={summed.crew} beside={shown.box} />}
      </div>
      {isMap && (
        <>
          <div className={styles.fade} data-at="top" data-more={(more.up && !covered) || undefined} />
          <div className={styles.fade} data-at="bottom" style={{ bottom }} data-more={(more.down && !covered) || undefined} />
        </>
      )}
      {map && !map.bare && !covered && <SizeControl size={map.size} fitted={chosen === undefined} onStep={step} onFit={() => choose(undefined)} />}
    </>
  );
}

/** The room of the stage and the strip under it. A frame that is not shown has none, and keeps what it had. */
function useRoom(stage: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const box = stage.current?.parentElement;
    if (!box) return;
    const measure = () => box.clientHeight > 0 && setRoom({ width: box.clientWidth, height: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [stage]);
  return room;
}

/** Whether there is more of the map over and under what shows. `key` changes with what may change it. */
function useMore(stage: RefObject<HTMLElement | null>, on: boolean, key: string) {
  const [more, setMore] = useState({ up: false, down: false });
  const look = () => {
    const box = stage.current;
    if (!box || !on) return;
    const now = { up: box.scrollTop > 1, down: box.scrollHeight - box.scrollTop - box.clientHeight > 1 };
    setMore((old) => (old.up === now.up && old.down === now.down ? old : now));
  };
  const latest = useEffectEvent(look);
  useLayoutEffect(() => latest(), [key, on]);
  return { more, look };
}
