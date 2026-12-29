// Small parts that several places of the First Mate's screen share.

import type { ProjectIcon } from "pomade-kit/protocol";
import { createContext, Fragment, type ReactElement, type ReactNode, useContext, useState } from "react";

import type { GroupLine, MateFile, Ref, StopsWork } from "../../firstMate/api";
import { Button } from "../core/Button";
import { FlagIcon, SelectIcon } from "../core/icons";
import { Menu } from "../core/Menu";
import { type Part, type Picture, usePart } from "../session/parts";
import { FileChip } from "../session/SessionLine";
import styles from "./parts.module.css";
import { andNames, type Card, type Kind, KINDS, runsOf } from "./standing";

const Line = ({ children }: { children: ReactNode }): ReactElement => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const DocumentsIcon = (): ReactElement => (
  <Line>
    <path d="M4 2.2h5.2L12 5v8.8H4zM9.2 2.2V5H12M6 8h4M6 10.5h4" />
  </Line>
);
export const FilesIcon = (): ReactElement => (
  <Line>
    <path d="M2.2 4.4a1.2 1.2 0 0 1 1.2-1.2h2.9l1.6 1.7h4.7a1.2 1.2 0 0 1 1.2 1.2v5.5a1.2 1.2 0 0 1-1.2 1.2H3.4a1.2 1.2 0 0 1-1.2-1.2z" />
  </Line>
);
/** Dots around a middle: all that waits, around the First Mate. */
export const CircleIcon = (): ReactElement => (
  <Line>
    <circle cx="8" cy="8" r="1.7" />
    <path d="M8 2.1v.01M12.2 3.8v.01M13.9 8v.01M12.2 12.2v.01M8 13.9v.01M3.8 12.2v.01M2.1 8v.01M3.8 3.8v.01" strokeWidth="2" />
  </Line>
);
/** To the whole height, and back to half of it. */
export const TallIcon = ({ back }: { back: boolean }): ReactElement => (
  <Line>
    <path d={back ? "M8 2v4M5.8 4.2 8 6.3l2.2-2.1M8 14v-4M5.8 11.8 8 9.7l2.2 2.1" : "M8 6.3V2M5.8 4 8 1.9 10.2 4M8 9.7V14M5.8 12 8 14.1l2.2-2.1"} />
  </Line>
);
export const FoldIcon = (): ReactElement => (
  <Line>
    <path d="M4 8h8" />
  </Line>
);
export const CloseIcon = (): ReactElement => (
  <Line>
    <path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6" />
  </Line>
);
/** The group's icon as Pomade shows it; one without has the Group Leaders' flag. */
export function GroupIcon({ icon }: { icon: ProjectIcon | null }): ReactElement {
  if (icon?.kind === "emoji") return <span aria-hidden="true">{icon.text}</span>;
  if (icon === null)
    return (
      <span className={styles.icon} aria-hidden="true">
        <FlagIcon size={13} />
      </span>
    );
  const { url, tint } = icon;
  return <span className={styles.icon} data-tint={tint || undefined} style={tint ? { maskImage: `url(${JSON.stringify(url)})` } : { backgroundImage: `url(${JSON.stringify(url)})` }} aria-hidden="true" />;
}

/** `name`: as it was when the request went there, for a group that is gone since. */
export function GroupName({ groups, id, name }: { groups: readonly GroupLine[]; id: string; name?: string | undefined }): ReactElement {
  const group = groups.find((each) => each.id === id);
  return (
    <span className={styles.nowrap}>
      {group && (
        <>
          <GroupIcon icon={group.icon} />{" "}
        </>
      )}
      {group?.name ?? name ?? "a group that is gone"}
    </span>
  );
}

export function Tool({ label, onPress, children, pressed, id }: { label: string; onPress: () => void; children: ReactNode; pressed?: boolean; id?: string }): ReactElement {
  return (
    <button type="button" id={id} className={styles.tool} aria-label={label} title={label} aria-pressed={pressed} onClick={onPress}>
      {children}
    </button>
  );
}

export const KindWord = ({ kind }: { kind: Card["kind"] }): ReactElement => (
  <span className={styles.kind} data-kind={kind}>
    {KINDS[kind]}
  </span>
);

const AS = [
  ["request", "Request"],
  ["conversation", "Conversation"],
] as const;
/** How the First Mate took a message, and the one switch that changes it. `as` is undefined while it can't tell; without `onSwitch` it only says so. */
export const TakenAs = ({ as, onSwitch }: { as: Kind | undefined; onSwitch: ((to: Kind) => void) | undefined }): ReactElement => (
  <span className={styles.takenAs} role="group" aria-label="The First Mate took this as">
    {AS.map(([each, name]) => (
      <button key={each} type="button" aria-pressed={as === each} disabled={!onSwitch} onClick={() => as !== each && onSwitch?.(each)}>
        {name}
      </button>
    ))}
  </span>
);

/** A menu of groups; off without `onPick`. */
export function PickGroup({ groups, label, look = "plain", hint, onPick }: { groups: readonly GroupLine[]; label: ReactNode; look?: "plain" | "ghost"; hint?: string; onPick: ((id: string) => void) | undefined }): ReactElement {
  const [at, setAt] = useState<{ x: number; y: number }>();
  return (
    <span className={styles.pick}>
      <span
        className={styles.pick}
        onClick={({ currentTarget }) => {
          if (!onPick) return;
          const { left, bottom } = currentTarget.getBoundingClientRect();
          setAt({ x: left, y: bottom + 4 });
        }}
      >
        <Button size="small" look={look} hint={hint} onPress={onPick && (() => undefined)}>
          {label}
          <SelectIcon />
        </Button>
      </span>
      {at && onPick && <Menu at={at} label="Groups" onClose={() => setAt(undefined)} items={groups.map(({ id, name, icon }) => ({ label: icon?.kind === "emoji" ? `${icon.text}  ${name}` : name, run: () => onPick(id) }))} />}
    </span>
  );
}

/** Opens a request or a conversation by its number; undefined for one that is not among those the screen has. */
export type Opens = (kind: Kind, ref: Pick<Ref, "number">) => (() => void) | undefined;
export const OpensContext = createContext<Opens>(() => undefined);

/** A number that opens what it stands for. */
export function NumberLink({ kind, number, children }: { kind: Kind; number: number; children: ReactNode }): ReactElement {
  const open = useContext(OpensContext)(kind, { number });
  if (!open) return <>{children}</>;
  return (
    <button type="button" className={styles.link} onClick={open}>
      {children}
    </button>
  );
}

/** Words with `R-12` and `C-5` in them as links. */
export const Words = ({ text }: { text: string }): ReactElement => (
  <>
    {runsOf(text).map(({ text: words, mention }, at) =>
      mention ? (
        <NumberLink key={at} {...mention}>
          {words}
        </NumberLink>
      ) : (
        <Fragment key={at}>{words}</Fragment>
      ),
    )}
  </>
);

/** The pictures the Owner sent, by the file's id. */
export const SentPictures = createContext<Part<Picture | null> | undefined>(undefined);

export function SentFile({ file: { id, name, kind, size }, children }: { file: MateFile; children?: ReactNode }): ReactElement {
  const pictures = useContext(SentPictures);
  const picture = usePart(pictures ?? NO_PICTURES, kind === "picture" && pictures ? id : undefined);
  return (
    <FileChip name={name} bytes={size} sign={picture ? <img src={picture.src} alt="" /> : undefined}>
      {children}
    </FileChip>
  );
}
const NO_PICTURES: Part<Picture | null> = { known: new Map(), read: () => Promise.resolve(null) };

/** Calling back what a group has begun closes its work, so it is asked once. */
export function StopsWorkQuestion({ who, tasks, onStop, onLeave }: { who: ReactNode; tasks: StopsWork["tasks"]; onStop: () => void; onLeave: () => void }): ReactElement {
  const keys = andNames(tasks.map(({ key }) => key));
  return (
    <div className={styles.sure} role="group" aria-label="Close its work?">
      <span>
        {who} has begun with it. {keys} would be closed, {tasks.length === 1 ? "its" : "their"} changes are kept.
      </span>
      <span className={styles.acts}>
        <Button size="small" look="stop" onPress={onStop}>
          Close {tasks.length > 2 ? `${tasks.length} tasks` : keys}
        </Button>
        <Button size="small" look="ghost" onPress={onLeave}>
          Leave it
        </Button>
      </span>
    </div>
  );
}
