// "How the crew runs", first in the settings: the crew's two ways of working. A press on the one that is off opens what
// a switch does, and Switch does it; the section stays through it and says how it came out.

import { type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { Sessions } from "../../engine/api";
import type { SwitchLook } from "../../engine/switchApi";
import { Button } from "../core/Button";
import crewmates from "./Crewmates.module.css";
import styles from "./HowCrewRuns.module.css";
import page from "./SettingsPage.module.css";
import { heldWords, HOLD_WORDS, mateWords, staysWords, waitsWords, WAY_ABOUT, WAY_NAME, workWords } from "./switchWords";
import type { Switch } from "./useSwitch";

/** Claude Code starts to say who is signed in. */
const TOLD_WITHIN_MS = 5000;

const WAYS = ["terminals", "own"] as const;
const other = (way: Sessions): Sessions => (way === "own" ? "terminals" : "own");

export type HowCrewRunsProps = {
  /** The way that is on. */
  on: Sessions;
  way: Switch;
  /** Whether the crew's own sessions have an account; undefined until that is known. */
  signedIn: boolean | undefined;
};

export function HowCrewRuns({ on, way, signedIn }: HowCrewRunsProps): ReactElement {
  const { look, choose, close, go } = way;
  // Whether to sign in is known a moment after the switch to the crew's own sessions, which is under way until then.
  const isUntold = way.phase === "done" && on === "own" && signedIn === undefined;
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    if (!isUntold) return;
    const timer = setTimeout(() => setLate(true), TOLD_WITHIN_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [isUntold]);
  const phase = isUntold && !isLate ? "switching" : way.phase;
  const heading = useId();
  const field = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  // While it switches the way is on already, or not yet.
  const target = useRef(other(on));
  if (phase === "choosing") target.current = other(on);
  const picked = phase === "choosing" || phase === "switching" ? target.current : on;
  const from = phase === "switching" ? other(target.current) : on;
  const waits = look?.sessions === from ? waitsWords(look.waits) : undefined;

  // The button that was pressed is gone: the keyboard stays with what is said in its place.
  useEffect(() => {
    if (phase === "switching") detail.current?.focus({ preventScroll: true });
  }, [phase]);
  const leave = () => {
    close();
    // The choice goes back to the way that is on.
    field.current?.querySelector<HTMLInputElement>(`input[value="${on}"]`)?.focus({ preventScroll: true });
  };

  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2 id={heading}>How the crew runs</h2>
      <p className={crewmates.hint}>For the Group Leaders and crewmates of all groups. Both ways share groups, projects and standing directions.</p>
      <div ref={field} className={page.choices}>
        {WAYS.map((each) => (
          <label key={each} className={`${page.choice} ${styles.way}`} data-off={phase === "switching" || undefined}>
            <input type="radio" name="way" value={each} checked={picked === each} disabled={phase === "switching"} onChange={() => choose(each)} />
            <div>
              {WAY_NAME[each]}
              <div className={crewmates.faint}>{WAY_ABOUT[each]}</div>
              {each !== from && waits !== undefined && <div className={styles.waits}>{waits}</div>}
            </div>
            {(phase === "choosing" || phase === "switching") && each === from && <span className={crewmates.faint}>On now</span>}
          </label>
        ))}
        {phase !== "rest" && (
          <div ref={detail} className={styles.detail} tabIndex={-1}>
            {phase === "choosing" && <Before look={look} on={on} refusal={way.refusal} onCancel={leave} onSwitch={go} />}
            {phase !== "choosing" && (
              <div role="status">
                {phase === "switching" ? (
                  <Says>Switching… Crew is back in a few seconds.</Says>
                ) : (
                  <Says title={`The crew runs in ${WAY_NAME[on]} now`}>{on === "own" && signedIn === false ? "It starts working once you sign in below." : "Each Group Leader begins with your next message, in a clean conversation. It knows GROUP.md, your standing directions and its open tasks here."}</Says>
                )}
              </div>
            )}
            {phase === "done" && (
              <Foot>
                <Button onPress={leave}>Close</Button>
              </Foot>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** What a press on Switch would do now, or why it cannot be pressed. */
function Before({ look, on, refusal, onCancel, onSwitch }: { look: SwitchLook | undefined; on: Sessions; refusal: string | undefined; onCancel: () => void; onSwitch: () => void }): ReactElement {
  const foot = (canSwitch: boolean) => (
    <Foot note={refusal !== look?.problem ? refusal : undefined}>
      <Button onPress={onCancel}>Cancel</Button>
      <Button look="primary" onPress={canSwitch ? onSwitch : undefined}>
        Switch
      </Button>
    </Foot>
  );
  if (look?.sessions !== on)
    return (
      <>
        <Says>Crew’s background part does not answer. Asking again…</Says>
        {foot(false)}
      </>
    );
  if (look.holders.length > 0) {
    const { title, text } = heldWords(look.holders);
    return (
      <>
        <Says title={title}>{text}</Says>
        <ul>
          {look.holders.map(({ groupId, group, key, title: task, why }) => (
            <li key={`${groupId ?? ""} ${key}`}>
              <div>
                <b>{`${key} · ${withoutCodeMarks(task)}`}</b>
                <small>{group}</small>
              </div>
              <span>{HOLD_WORDS[why]}</span>
            </li>
          ))}
        </ul>
        {foot(false)}
      </>
    );
  }
  if (look.problem !== undefined)
    return (
      <>
        <Says title="Not now">{look.problem}</Says>
        {foot(false)}
      </>
    );
  const stays = staysWords(look.stays, on);
  return (
    <>
      <Says title="What happens">{mateWords(look.mates)}</Says>
      {stays !== undefined && (
        <>
          <p className={styles.stays}>{stays}</p>
          <ul>
            {look.stays.map((work) => (
              <li key={work.groupId ?? ""}>
                <div>
                  <b>{work.name}</b>
                </div>
                <span>{workWords(work)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {foot(true)}
    </>
  );
}

const Says = ({ title, children }: { title?: string; children: ReactNode }): ReactElement => (
  <div className={styles.says}>
    {title !== undefined && <b>{title}</b>}
    <p>{children}</p>
  </div>
);

const Foot = ({ children, note }: { children: ReactNode; note?: string | undefined }): ReactElement => (
  <div className={styles.foot}>
    {note !== undefined && <p role="alert">{note}</p>}
    <div>{children}</div>
  </div>
);
