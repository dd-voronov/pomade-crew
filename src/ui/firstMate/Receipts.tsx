// What stands above the field: where the Owner's words went, and what the First Mate has to ask about them.

import { type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";

import type { GroupLine, MateFile, RequestLine, SortingLine } from "../../firstMate/api";
import { Button } from "../core/Button";
import { useArrival } from "../core/presses";
import { CloseIcon, GroupIcon, GroupName, PickGroup, SentFile, StopsWorkQuestion, TakenAs, Tool, Words } from "./parts";
import parts from "./parts.module.css";
import styles from "./Screen.module.css";
import type { OpenGroup } from "./Side";
import { type Kind, type Question, wordsOf } from "./standing";
import type { Sure } from "./useStopsWork";

const Files = ({ files }: { files: readonly MateFile[] | undefined }): ReactElement | null =>
  files && files.length > 0 ? (
    <div className={styles.sentFiles}>
      {files.map((file) => (
        <SentFile key={file.id} file={file} />
      ))}
    </div>
  ) : null;

const Said = ({ words, files }: { words: string; files: readonly MateFile[] | undefined }): ReactElement => (
  <>
    {words.trim() !== "" && (
      <p className={styles.saidWords} title={words}>
        {words}
      </p>
    )}
    <Files files={files} />
  </>
);

/** Its group is looked for. */
export const Looking = ({ words, names }: { words: string; names: readonly string[] }): ReactElement => (
  <div className={styles.receipt} role="status">
    <p className={styles.saidWords}>{words.trim() === "" ? names.join(", ") : words}</p>
    <p className={styles.where}>Finds out where it belongs…</p>
  </div>
);

const SETTLED_MS = 5000;

export type ReceiptProps = {
  request: RequestLine;
  groups: readonly GroupLine[];
  sure: Sure | undefined;
  busy: boolean;
  onGone: () => void;
  onCallBack: () => void;
  /** Undefined while the First Mate is off, which can only be called back from. */
  onSwitch: (() => void) | undefined;
  onGroup: OpenGroup;
};

/** Where a request went. One that its group took up clears itself, unless the Owner rests on it. */
export function Receipt({ request, groups, sure, busy, onGone, onCallBack, onSwitch, onGroup }: ReceiptProps): ReactElement {
  const { state, to, task, waits } = request;
  const [rests, setRests] = useState(false);
  const settled = state !== "on-its-way";
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (!settled || rests || sure || busy) return;
    const timer = setTimeout(() => gone.current(), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [settled, rests, sure, busy]);
  const name = groups.find(({ id }) => id === to?.id)?.name ?? to?.name;
  return (
    <div className={styles.receipt} role="status" onPointerEnter={() => setRests(true)} onPointerLeave={() => setRests(false)} onFocus={() => setRests(true)} onBlur={() => setRests(false)}>
      <Said words={request.words} files={request.files} />
      {sure ? (
        <StopsWorkQuestion who={to ? <GroupName groups={groups} {...to} /> : "The group"} tasks={sure.tasks} onStop={sure.go} onLeave={sure.leave} />
      ) : (
        <div className={styles.where}>
          <span className={styles.went}>
            →{" "}
            {to && (
              <button type="button" className={parts.link} title={`Open ${name ?? ""}`} onClick={({ currentTarget }) => onGroup(to.id, currentTarget.getBoundingClientRect())}>
                <GroupName groups={groups} {...to} />
              </button>
            )}{" "}
            <span className={styles.how} data-state={state}>
              {state === "on-its-way" ? `on its way${waits === undefined ? "" : `: ${waits}`}` : task ? `took it up as ${task.key}` : "took it up"}
            </span>
          </span>
          <span className={parts.acts}>
            <Button size="small" look="ghost" onPress={busy ? undefined : onCallBack}>
              Call back
            </Button>
            <TakenAs as="request" onSwitch={onSwitch} />
          </span>
        </div>
      )}
      <span className={styles.gone}>
        <Tool label="Put away" onPress={onGone}>
          <CloseIcon />
        </Tool>
      </span>
    </div>
  );
}

/** A greeting's reply. */
export const Replied = ({ message, onGone }: { message: SortingLine; onGone: () => void }): ReactElement => (
  <div className={styles.receipt} role="status">
    <Said words={message.text} files={message.files} />
    <p className={styles.question}>
      <Words text={message.reply ?? ""} />
    </p>
    <span className={styles.gone}>
      <Tool label="Put away" onPress={onGone}>
        <CloseIcon />
      </Tool>
    </span>
  </div>
);

export type AsksProps = {
  question: Question;
  /** How many more wait behind it. */
  more: number;
  groups: readonly GroupLine[];
  busy: boolean;
  /** This and `onSwitch` are undefined while the First Mate is off. */
  onPick: ((groupId: string) => void) | undefined;
  onSwitch: ((to: Kind) => void) | undefined;
  /** Files in place of those that are gone; undefined as the two above. */
  onAdd: ((files: readonly File[]) => void) | undefined;
  onDrop: () => void;
};

export function Asks({ question, more, groups, busy, onPick, onSwitch, onAdd, onDrop }: AsksProps): ReactElement {
  const holder = useRef<HTMLDivElement>(null);
  // It comes by itself, a while after the message.
  const [version] = useState(1);
  useArrival(holder, version, true);
  const picker = useRef<HTMLInputElement>(null);
  const { is } = question;
  const gone = is === "group" ? question.request.asks?.gone : undefined;
  const them = gone && gone.length > 1 ? "them" : "it";
  /** Something is left that can go without them. */
  const hasRest = is === "group" && (question.request.words.trim() !== "" || (question.request.files ?? []).length > 0);
  const { words, files, likely, why } =
    is === "group" ? { words: question.request.words, files: question.request.files, likely: question.request.asks?.likely ?? [], why: question.request.asks?.why } : { words: question.message.text, files: question.message.files, likely: [], why: question.message.why };
  const near = likely.flatMap((id) => groups.find((group) => group.id === id) ?? []);
  const asked: Record<Question["is"], ReactNode> = { group: "Which group is this for?", which: "Is this a request or a conversation?", waits: "Not passed on yet." };
  return (
    <div ref={holder} className={styles.receipt} data-asks="" role="group" aria-label="The First Mate asks">
      <Said words={is === "group" ? wordsOf(question.request) : words} files={is === "group" && words.trim() === "" ? undefined : files} />
      <p className={styles.question}>
        <b>{gone ? `Add ${them} again?` : asked[is]}</b> {why}
        {more > 0 && ` ${more} more ${more === 1 ? "question waits" : "questions wait"}.`}
      </p>
      <div className={styles.choices}>
        {gone && (
          <>
            <Button size="small" onPress={busy || !onAdd ? undefined : () => picker.current?.click()}>
              Add {them} again
            </Button>
            <input
              ref={picker}
              type="file"
              multiple={gone.length > 1}
              hidden
              onChange={({ target }) => {
                if (target.files?.length) onAdd?.([...target.files]);
                target.value = "";
              }}
            />
            {hasRest &&
              (near[0] ? (
                <Button size="small" onPress={busy || !onPick ? undefined : () => near[0] && onPick(near[0].id)}>
                  Send without {them}
                </Button>
              ) : (
                <PickGroup groups={groups} label={`Send without ${them}`} onPick={onPick} />
              ))}
          </>
        )}
        {is !== "which" && !gone && (
          <>
            {near.map((group) => (
              <Button key={group.id} size="small" onPress={busy || !onPick ? undefined : () => onPick(group.id)}>
                <GroupIcon icon={group.icon} /> {group.name}
              </Button>
            ))}
            <PickGroup groups={groups.filter(({ id }) => !likely.includes(id))} label={near.length > 0 ? "Another group" : "Choose a group"} onPick={onPick} />
          </>
        )}
        <Button size="small" look="ghost" hint="The words come back into the field" onPress={busy ? undefined : onDrop}>
          Don’t send
        </Button>
        <span className={parts.gap} />
        <TakenAs as={is === "group" ? "request" : undefined} onSwitch={gone && !hasRest ? undefined : onSwitch} />
      </div>
    </div>
  );
}
