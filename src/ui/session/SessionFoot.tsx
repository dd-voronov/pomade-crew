// The foot of a session: where its agent stands, and the box for the Owner's words to it.

import type { HostClient } from "pomade-kit/sdk";
import { type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactElement, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { type SessionKey, type SessionStanding, WORDS_MAX } from "../../engine/sessionApi";
import { type Chosen, choose, handOver, letGo } from "./chosenFiles";
import { elapsedWords } from "./heldLines";
import { isBlank, type Kept } from "./kept";
import { Clip, IdleMark, PausedMark, WaitingMark, WorkingMark } from "./marks";
import { sendWords } from "./sessionCalls";
import { FileChip } from "./SessionLine";
import styles from "./Session.module.css";

/** From here on the characters are counted. */
const COUNTED_FROM = 3200;
const BOX_HIGH = 120;
const NOT_SENT = "This line could not be sent right now.";

type Open = Exclude<SessionStanding, "closed">;
const MARKS: Record<Open, ReactElement> = { working: <WorkingMark />, waiting: <WaitingMark />, idle: <IdleMark />, paused: <PausedMark /> };
const WORDS: Record<Open, string> = { working: "Working…", waiting: "Waiting on you", idle: "Idle", paused: "Paused · you hold its browser" };

export function Standing({ is, since, stopping, onStop, onShowCard, onInside }: { is: Open; since: number | null; stopping: boolean; /** Undefined for an agent whose turn is not the Owner's to end. */ onStop: (() => void) | undefined; onShowCard: (() => void) | undefined; onInside: () => void }): ReactElement {
  return (
    <div className={styles.standing} data-is={is}>
      <span className={styles.sign}>{MARKS[is]}</span>
      <span role="status">{WORDS[is]}</span>
      {is === "working" && since !== null && <Elapsed since={since} />}
      {is === "working" && onStop && (
        <>
          <span>·</span>
          <span>
            <kbd>⌃C</kbd>
            <span className={styles.hint}> to interrupt</span>
          </span>
          <span>·</span>
          <button type="button" className={styles.fold} disabled={stopping} onClick={onStop}>
            {stopping ? "Stopping…" : "Stop"}
          </button>
        </>
      )}
      {is === "waiting" && onShowCard && (
        <>
          <span>·</span>
          <button type="button" className={styles.fold} onClick={onShowCard}>
            Show the card
          </button>
        </>
      )}
      <InsideButton onPress={onInside} />
    </div>
  );
}

/** Shows what the session's agent was given and holds. */
export const InsideButton = ({ onPress }: { onPress: () => void }): ReactElement => (
  <button type="button" className={`${styles.fold} ${styles.toInside}`} title="What this agent was given to read, its tools and files, and how full its context is" onClick={onPress}>
    Inside
  </button>
);

function Elapsed({ since }: { since: number }): ReactElement {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return <span className={styles.elapsed}>{elapsedWords(now - since)}</span>;
}

let pen: CanvasRenderingContext2D | null | undefined;
const widthOf = (words: string, font: string): number => {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return 0;
  pen.font = font;
  return pen.measureText(words).width;
};

/** Files dropped anywhere on the session. */
export type Drop = { over: boolean; on: Pick<React.HTMLAttributes<HTMLElement>, "onDragOver" | "onDragLeave" | "onDrop"> };
export function useDrop(take: ((files: File[]) => void) | undefined): Drop {
  const [over, setOver] = useState(false);
  return {
    over,
    on: {
      onDragOver: (event: DragEvent) => {
        if (!take || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false);
      },
      onDrop: (event: DragEvent) => {
        setOver(false);
        if (!take || event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        take([...event.dataTransfer.files]);
      },
    },
  };
}

export type SessionBoxProps = {
  /** Stands under the box while nothing is wrong. */
  status: ReactElement;
  host: HostClient;
  sessionKey: SessionKey;
  kept: Kept;
  who: "crewmate" | "Group Leader";
  working: boolean;
  field: RefObject<HTMLTextAreaElement | null>;
  over: boolean;
  /** Takes files from elsewhere: what was dropped on the session. */
  takes: RefObject<((files: File[]) => void) | undefined>;
  /** Puts words that were cancelled back into the box, if it is empty. */
  gives: RefObject<((words: string) => void) | undefined>;
  /** What went wrong beside the box, until something is typed. */
  problem: string | undefined;
  onSent: () => void;
};

export function SessionBox({ status, host, sessionKey, kept, who, working, field, over, takes, gives, problem, onSent }: SessionBoxProps): ReactElement {
  const [text, setText] = useState(kept.draft);
  const [files, setFiles] = useState(kept.files);
  const [refusal, setRefusal] = useState<string>();
  const [sending, setSending] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const length = text.trim().length;
  const tooLong = length > WORDS_MAX;
  useEffect(() => setRefusal(problem), [problem]);

  const keep = (next: { text?: string; files?: readonly Chosen[] }) => {
    if (next.text !== undefined) setText((kept.draft = next.text));
    if (next.files !== undefined) setFiles((kept.files = next.files));
  };
  const focus = () => field.current?.focus({ preventScroll: true });
  const add = (list: File[]) => {
    if (sending) return;
    setRefusal(undefined);
    void choose(kept.files, list).then(({ taken, refusal: why }) => {
      keep({ files: [...kept.files, ...taken] });
      setRefusal(why);
      focus();
    });
  };
  useEffect(() => {
    takes.current = add;
  });
  /** Words that come while others are on their way wait until the box is empty. */
  const givenBack = useRef<string>(undefined);
  useEffect(() => {
    gives.current = (words) => {
      if (sending) givenBack.current ??= words;
      else if (isBlank(kept)) keep({ text: words });
    };
    return () => void (gives.current = undefined);
  });
  const send = async () => {
    if (sending || tooLong || (length === 0 && files.length === 0)) return;
    setSending(true);
    setRefusal(undefined);
    const said = await handOver(host, sessionKey, files).then(
      (handed) => sendWords(host, sessionKey, text.trim(), handed),
      (error: unknown) => {
        console.error("Crew: a file was not handed over", error);
        return NOT_SENT;
      },
    );
    setSending(false);
    setRefusal(said);
    if (said === undefined) {
      files.forEach(letGo);
      keep({ text: givenBack.current ?? "", files: [] });
      onSent();
    }
    givenBack.current = undefined;
    focus();
  };

  // As high as its words, six lines at most.
  const size = useCallback(() => {
    const box = field.current;
    if (!box || box.clientWidth === 0) return;
    box.style.height = "20px";
    const high = box.scrollHeight;
    box.style.height = `${Math.min(BOX_HIGH, Math.max(20, high))}px`;
    box.style.overflowY = high > BOX_HIGH ? "auto" : "hidden";
  }, [field]);
  useLayoutEffect(size, [size, text]);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const box = field.current;
    if (!box) return;
    const measure = () => {
      setWidth(box.clientWidth);
      size();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [field, size]);
  const wanted = who === "Group Leader" ? "Message to the Group Leader" : working ? "Tell the crewmate something; it hears it at its next step" : "Tell the crewmate what to do next";
  const fits = width === 0 || !field.current || widthOf(wanted, getComputedStyle(field.current).font) + 2 <= width;

  return (
    <>
      {files.length > 0 && (
        <div className={styles.chosen}>
          {files.map((each) => (
            <FileChip key={each.id} name={each.name} bytes={each.file.size} sign={each.src === undefined ? undefined : <img src={each.src} alt="" />}>
              <button
                type="button"
                aria-label={`Take away ${each.name}`}
                title="Take away"
                data-in-a-row=""
                onClick={() => {
                  if (!sending) {
                    letGo(each);
                    keep({ files: files.filter(({ id }) => id !== each.id) });
                  }
                  focus();
                }}
              >
                ×
              </button>
            </FileChip>
          ))}
        </div>
      )}
      <div
        className={styles.box}
        data-over={over || undefined}
        onClick={({ target }) => {
          if (target instanceof Element && !target.closest("button, textarea, input")) focus();
        }}
      >
        <span className={styles.prompt} aria-hidden="true">
          &gt;
        </span>
        <textarea
          ref={field}
          rows={1}
          aria-label={`Message to the ${who}`}
          placeholder={fits ? wanted : `Message to the ${who}`}
          spellCheck={false}
          readOnly={sending}
          value={text}
          onChange={({ target }) => {
            keep({ text: target.value });
            setRefusal(undefined);
          }}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void send();
          }}
          onPaste={(event: ClipboardEvent) => {
            if (event.clipboardData.files.length === 0) return;
            event.preventDefault();
            add([...event.clipboardData.files]);
          }}
        />
        <button type="button" className={styles.add} title="Add files" aria-label={`Add files for the ${who}`} onClick={() => picker.current?.click()}>
          <Clip />
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={({ target }) => {
            add([...(target.files ?? [])]);
            target.value = "";
          }}
        />
      </div>
      <div className={styles.under}>
        {refusal !== undefined ? (
          <span data-bad="" role="alert">
            {refusal}
          </span>
        ) : tooLong ? (
          <span data-bad="">Too long to send. Shorten it.</span>
        ) : (
          status
        )}
        {length < COUNTED_FROM ? (
          refusal === undefined && <span className={styles.to}>to the {who} · ↩</span>
        ) : (
          <span className={styles.count} data-bad={tooLong || undefined}>
            {length.toLocaleString("en-US")} / {WORDS_MAX.toLocaleString("en-US")}
          </span>
        )}
      </div>
    </>
  );
}
