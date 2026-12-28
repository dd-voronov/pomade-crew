// One line of a session, by its kind: a dot before what the agent said or did, an elbow before what a call answered, and
// `>` before what it was told. Crew's own tools read as blocks. After Infinitary's `src/renderer/src/cards/CrewmateLines.tsx`:
// MIT License, Copyright (c) 2026 Infinitary Labs, Inc. (`LICENSE` beside this file).

import { type CSSProperties, memo, type ReactElement, type ReactNode } from "react";

import type { DiffRow, PlanState, SentLine, SessionCard, SessionChange, SessionLine as Line, SessionSender, ToolLine } from "../../engine/sessionApi";
import { Button } from "../core/Button";
import { CodeText } from "../core/CodeText";
import { cardOf, diffWords, firstLine, plural, sizeWords } from "./heldLines";
import { Done, Dot, Elbow, FileMark, Next, Now, Prompt, Skipped } from "./marks";
import { type Parts, type Picture, usePart } from "./parts";
import styles from "./Session.module.css";

export type SessionLineProps = {
  line: Line;
  parts: Parts;
  /** A call that has no answer yet and runs. */
  running: boolean;
  /** What was opened: folds by their line's id, pictures by their own. */
  open: ReadonlySet<string>;
  /** `line`: the line it is in, when `id` is not its own. */
  onToggle: (id: string, line?: string) => void;
  cards: readonly SessionCard[];
  change: SessionChange | null;
  /** Undefined: there is no place to show one. */
  onShowCard: ((cardId: string) => void) | undefined;
  onOpenLink: (url: string) => void;
  /** The line is on its way out of the queue. */
  cancelling: boolean;
  /** Takes a queued line out of the queue, by its `cancel`. */
  onCancel: (id: string) => void;
};

type Tone = "hot" | "you" | "bad";
function Row({ mark, tone, at, children }: { mark: ReactNode; tone?: Tone | undefined; /** Beside what the mark stands. */ at?: "block" | "words"; children: ReactNode }): ReactElement {
  return (
    <div className={styles.line}>
      <span className={styles.mark} data-tone={tone} data-at={at}>
        {mark}
      </span>
      <div className={styles.said}>{children}</div>
    </div>
  );
}

function Fold({ open, label, onPress }: { open: boolean; label: string; onPress: () => void }): ReactElement {
  return (
    <span className={styles.foldPlace}>
      {" · "}
      <button type="button" className={styles.fold} aria-expanded={open} data-in-a-row="" onClick={onPress}>
        {open ? "fold" : label}
      </button>
    </span>
  );
}

export function Shot({ picture, name, large, onPress }: { picture: Picture; name: string; large: boolean; onPress: () => void }): ReactElement {
  const does = large ? "Show smaller" : "Show larger";
  return (
    <button type="button" className={styles.shot} style={{ "--ratio": picture.ratio } as CSSProperties} data-large={large || undefined} title={does} aria-label={`${name}. ${does}`} data-in-a-row="" onClick={onPress}>
      <img src={picture.src} alt="" />
    </button>
  );
}

function LoadedShot({ parts, of, line, name, open, onToggle }: Pick<SessionLineProps, "parts" | "open" | "onToggle"> & { of: string; line: string; name: string }): ReactElement | null {
  const picture = usePart(parts.picture, of);
  if (picture === undefined) return <span className={styles.shotComes} />;
  return picture && <Shot picture={picture} name={name} large={open.has(of)} onPress={() => onToggle(of, line)} />;
}

export function FileChip({ name, bytes, sign, children }: { name: string; bytes: number; sign?: ReactNode; children?: ReactNode }): ReactElement {
  return (
    <span className={styles.file}>
      {fileParts(name, bytes, sign ?? <FileMark />, name)}
      {children}
    </span>
  );
}

/** What a file's chip says; its text is one name for whoever hears it. */
export const fileParts = (name: string, bytes: number, sign: ReactNode, hint?: string): ReactElement => (
  <>
    <span className={styles.fileSign}>{sign}</span>
    <span className={styles.fileName} title={hint}>
      {name}
    </span>
    <span className={styles.fileSize}>{sizeWords(bytes)}</span>
  </>
);

const SIGNS: Record<DiffRow["kind"], string> = { added: "+ ", removed: "- ", context: "  ", gap: "" };

function Result({ line: { id, result, diff }, parts, running, open: opened, onToggle }: { line: ToolLine } & Pick<SessionLineProps, "parts" | "running" | "open" | "onToggle">): ReactElement {
  const open = opened.has(id);
  const whole = usePart(parts.result, open && !diff ? result?.ref : undefined);
  const more = result ? result.lines - 1 : 0;
  const label = diff ? (diff.rows.length > 0 ? "open" : undefined) : more > 0 ? `+${plural(more, "line")}` : result?.preview.endsWith("…") ? "open" : undefined;
  const words = diff ? diffWords(diff) : !result ? (running ? "running…" : "no result") : result.lines > 0 ? result.preview : result.pictures.length > 0 ? plural(result.pictures.length, "picture") : "no output";
  return (
    <Row mark={<Elbow />}>
      <span className={styles.result} data-error={result?.error || undefined}>
        {words}
      </span>
      {label !== undefined && <Fold open={open} label={label} onPress={() => onToggle(id)} />}
      {open && diff && (
        <div className={styles.diff}>
          {diff.rows.map(({ kind, text }, at) => (
            <div key={at} data-kind={kind}>
              {SIGNS[kind]}
              {text}
            </div>
          ))}
          {diff.more > 0 && <div>{`  ${plural(diff.more, "more line")}`}</div>}
        </div>
      )}
      {open && !diff && whole && (
        <div className={styles.out} tabIndex={0}>
          {whole.text}
          {whole.cut > 0 && <div className={styles.cut}>{plural(whole.cut, "more character")} {whole.cut === 1 ? "is" : "are"} not shown.</div>}
        </div>
      )}
      {open && !diff && whole === null && <div className={styles.note}>Its answer is not there any more.</div>}
      {result && result.pictures.length > 0 && (
        <div className={styles.shots}>
          {result.pictures.map(({ ref }) => (
            <LoadedShot key={ref} parts={parts} of={ref} line={id} name="A picture it saw" open={opened} onToggle={onToggle} />
          ))}
        </div>
      )}
    </Row>
  );
}

const FROM: Record<SessionSender, string> = { owner: "", mate: "Group Leader", app: "From the app" };

function Sent({ line: { id, from, text, waits, cancel, pictures, files }, parts, open: opened, onToggle, cancelling, onCancel }: { line: SentLine } & Pick<SessionLineProps, "parts" | "open" | "onToggle" | "cancelling" | "onCancel">): ReactElement {
  const own = from === "owner";
  const { first, rest } = firstLine(text);
  const open = opened.has(id);
  return (
    <Row mark={<Prompt />} tone={own ? "you" : undefined}>
      <span className={styles.sent} data-own={own || undefined}>
        {!own && <span className={styles.who}>{FROM[from]}</span>}
        {own ? text : first}
      </span>
      {!own && rest !== "" && <Fold open={open} label="open" onPress={() => onToggle(id)} />}
      {!own && open && <div className={styles.sent}>{rest}</div>}
      {waits && (
        <span className={styles.waits}>
          {waits === "queued" ? "queued" : "never delivered"}
          {cancel !== undefined && (
            <>
              {" · "}
              <button type="button" className={styles.fold} title="The Group Leader does not get this message" disabled={cancelling} onClick={() => onCancel(cancel)}>
                {cancelling ? "Cancelling…" : "Cancel"}
              </button>
            </>
          )}
        </span>
      )}
      {(pictures ?? files) && (
        <div className={styles.sentFiles}>
          {pictures?.map(({ ref, name }) => (
            <LoadedShot key={ref} parts={parts} of={ref} line={id} name={name} open={opened} onToggle={onToggle} />
          ))}
          {files?.map(({ name, bytes }, at) => (
            <FileChip key={at} name={name} bytes={bytes} />
          ))}
        </div>
      )}
    </Row>
  );
}

const STEP: Record<PlanState, ReactElement> = { done: <Done />, current: <Now />, next: <Next />, skipped: <Skipped /> };
const STOPPED: Record<SessionSender, string> = { owner: "You stopped its turn.", mate: "Your Group Leader stopped its turn.", app: "Crew stopped its turn." };

function Block({ head, children }: { head: ReactNode; children: ReactNode }): ReactElement {
  return (
    <Row mark={<Dot />} at="block">
      <div className={styles.block}>
        <div className={styles.blockHead}>{head}</div>
        {children}
      </div>
    </Row>
  );
}

export const SessionLine = memo(function SessionLine(props: SessionLineProps): ReactElement {
  const { line, open: opened, onToggle, cards, change, onShowCard, onOpenLink } = props;
  const open = opened.has(line.id);
  const toggle = () => onToggle(line.id);
  switch (line.kind) {
    case "brief":
      return (
        <Row mark={<Prompt />}>
          <div className={styles.brief}>
            <b>The brief</b>
            <span className={styles.briefStart}>{firstLine(line.text).first}</span>
            <Fold open={open} label="open" onPress={toggle} />
          </div>
          {open && (
            <div className={styles.out} tabIndex={0}>
              {line.text}
            </div>
          )}
        </Row>
      );
    case "said":
      return (
        <Row mark={<Dot />} at="words">
          <div className={styles.words}>{line.text}</div>
        </Row>
      );
    case "tool":
      return (
        <>
          <Row mark={<Dot />} tone={props.running ? "hot" : undefined}>
            <span className={styles.name}>{line.name}</span>
            {line.target !== "" && `(${line.target})`}
            {line.reading !== "" && <span className={styles.reading}> {line.reading}</span>}
          </Row>
          <Result {...props} line={line} />
        </>
      );
    case "sent":
      return <Sent {...props} line={line} />;
    case "plan": {
      const counted = line.items.filter(({ state }) => state !== "skipped");
      return (
        <Block head={counted.length === 0 ? "Progress" : `Plan · ${counted.filter(({ state }) => state === "done").length} of ${counted.length}`}>
          {line.text !== "" && <div className={styles.blockTitle}>{line.text}</div>}
          {line.items.length > 0 && (
            <div className={styles.steps}>
              {line.items.map(({ label, state }, at) => (
                <div key={at} className={styles.step} data-state={state}>
                  {STEP[state]}
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}
        </Block>
      );
    }
    case "report":
      return (
        <Block
          head={
            <>
              Report
              {line.text !== line.summary && <Fold open={open} label="open" onPress={toggle} />}
            </>
          }
        >
          <div className={styles.blockTitle}>{line.summary}</div>
          {open && <div className={styles.blockText}>{line.text}</div>}
        </Block>
      );
    case "card": {
      const card = cardOf(cards, line);
      return (
        <Block head={card?.ending === undefined ? "Card" : `Card · ${card.ending}`}>
          <div className={styles.blockTitle}>
            <CodeText>{line.title}</CodeText>
          </div>
          {card && onShowCard && (
            <div className={styles.blockAct}>
              <Button size="small" onPress={() => onShowCard(card.id)}>
                Show the card
              </Button>
            </div>
          )}
        </Block>
      );
    }
    case "change": {
      const { label = "", url = null, checks = null } = change ?? {};
      return (
        <Block head="Pull request">
          <div className={styles.blockTitle}>
            <CodeText>{line.title}</CodeText>{" "}
            {url === null ? (
              label
            ) : (
              <button type="button" className={styles.fold} title="Open on GitHub" onClick={() => onOpenLink(url)}>
                {label || "Open"}
              </button>
            )}
          </div>
          {checks && (
            <div className={styles.step} data-checks={checks.state}>
              <Now />
              <span>{checks.words}</span>
            </div>
          )}
        </Block>
      );
    }
    case "stopped":
      return (
        <Row mark={<Dot />} tone="bad">
          <div className={styles.note}>{STOPPED[line.by]}</div>
        </Row>
      );
    case "compacted":
      return (
        <Row mark={<Dot />}>
          <div className={styles.note}>Its conversation was shortened to fit.</div>
        </Row>
      );
    case "failed":
      return (
        <Row mark={<Dot />} tone="bad">
          <div className={styles.note} data-bad="">
            Its turn failed: {line.text}
          </div>
        </Row>
      );
  }
});

/** What the agent writes now. */
export const LiveLine = ({ words }: { words: string }): ReactElement => (
  <Row mark={<Dot />} tone="hot" at="words">
    <div className={styles.words} data-live="">
      {words}
    </div>
  </Row>
);
