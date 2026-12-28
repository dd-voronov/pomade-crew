// What is inside a session, over its lines: how full its context is and with what, what its agent was given to read, each
// source by itself, its tools and the files it read. Read when it opens and when the Owner asks again.

import type { HostClient } from "pomade-kit/sdk";
import { Fragment, type KeyboardEvent, type ReactElement, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { InsideAnswer, InsideFile, InsideKeptOut, InsidePart, InsideTold, InsideTool } from "../../engine/insideApi";
import type { SessionKey } from "../../engine/sessionApi";
import { Button } from "../core/Button";
import { CaretIcon } from "../core/icons";
import { fullTime, shortTime } from "../core/time";
import { DirectionsText, DocumentText } from "./DocumentText";
import { plural } from "./heldLines";
import styles from "./Inside.module.css";
import { readInside } from "./sessionCalls";

type Known = Extract<InsideAnswer, { status: "ok" }>;
type Folds = { open: ReadonlySet<string>; toggle: (id: string) => void };

const count = (tokens: number): string => tokens.toLocaleString("en-US");
/** Two digits: an estimate says no more. */
const about = (tokens: number): string => `about ${count(Number(tokens.toPrecision(2)))} tokens`;
const sizeOf = (parts: readonly InsidePart[]): number => parts.reduce((sum, { text }) => sum + text.length, 0);
const When = ({ at }: { at: number }): ReactElement => <time title={fullTime(at)}>{shortTime(at, Date.now())}</time>;

/** What a section of a message is called where nothing of it is left to name it. */
const TAKEN: Readonly<Record<string, string>> = { group_document: "GROUP.md", other_groups: "The other groups", your_name: "Its name on your screens", crew_instructions: "Instructions from files", directions: "Your directions", brief: "The task’s brief" };

export type InsideProps = { host: HostClient; sessionKey: SessionKey; who: "crewmate" | "Group Leader"; onClose: () => void };

export function Inside({ host, sessionKey, who, onClose }: InsideProps): ReactElement {
  const [answer, setAnswer] = useState<InsideAnswer>();
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string>();
  const page = useRef<HTMLDivElement>(null);
  const lives = useRef(false);

  const read = useCallback(() => {
    setReading(true);
    setProblem(undefined);
    void readInside(host, sessionKey).then(
      (found) => {
        if (!lives.current) return;
        setAnswer(found);
        setFailed(false);
        setReading(false);
      },
      (error: unknown) => {
        console.error("Crew: the inside of a session was not read", error);
        if (!lives.current) return;
        setFailed(true);
        setReading(false);
      },
    );
  }, [host, sessionKey]);
  useEffect(() => {
    lives.current = true;
    read();
    page.current?.focus({ preventScroll: true });
    return () => {
      lives.current = false;
    };
  }, [read]);

  const toggle = useCallback(
    (id: string) =>
      setOpen((old) => {
        const next = new Set(old);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const openFile = ({ path, projectId, shown }: InsideFile): void => {
    setProblem(undefined);
    host.tabs.openFile({ path, projectId }).catch((error: unknown) => {
      console.error("Crew: a file was not opened", error);
      setProblem(`${shown} did not open.`);
    });
  };

  const folds = { open, toggle };
  return (
    <div
      className={styles.inside}
      role="region"
      aria-label="Inside"
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        // It closes this alone, and not the popup.
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header className={styles.head}>
        <h2>Inside this {who}</h2>
        <Button size="small" look="ghost" held={reading} onPress={() => !reading && read()}>
          Refresh
        </Button>
        <Button size="small" onPress={onClose}>
          Back to session
        </Button>
      </header>
      <div ref={page} className={styles.page} tabIndex={-1} aria-busy={reading}>
        {(problem !== undefined || (failed && answer)) && (
          <p className={styles.bad} role="alert">
            {problem ?? "It could not be read again. What stands here was read before."}
          </p>
        )}
        {!answer ? (
          <p className={styles.note}>{failed ? "It could not be read right now. Try Refresh in a moment." : "Reading…"}</p>
        ) : answer.status === "missing" ? (
          <p className={styles.note}>This session has not begun yet, or is not here any more.</p>
        ) : (
          <>
            <Context known={answer} />
            <Instructions known={answer} folds={folds} onOpenFile={openFile} />
            <Tools tools={answer.tools} folds={folds} />
            <Files files={answer.files} onOpenFile={openFile} />
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, about, children }: { title: string; about?: ReactNode; children: ReactNode }): ReactElement {
  return (
    <section className={styles.section} aria-label={title}>
      <h3>
        {title}
        {about !== undefined && <span className={styles.about}>{about}</span>}
      </h3>
      {children}
    </section>
  );
}

function Context({ known: { context, full } }: { known: Known }): ReactElement {
  if (!context)
    return (
      <Section title="Context">
        <p className={styles.note}>
          There is no count of this conversation’s context. Claude Code gives one only while the agent runs.
          {full && (
            <>
              {" "}
              The last answer took in and wrote {count(full.tokens)} tokens, <When at={full.at} />.
            </>
          )}
        </p>
      </Section>
    );
  const { shares, total, max, free, buffer, deferred, foldsAt, live, at, model } = context;
  const part = (tokens: number): string => {
    const percent = max > 0 ? (tokens / max) * 100 : 0;
    return tokens > 0 && percent < 0.1 ? "<0.1%" : `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
  };
  const row = (key: string, sign: string, name: string, tokens: number): ReactElement => (
    <div key={key} className={styles.share} role="row">
      <span className={styles.swatch} data-share={sign} aria-hidden="true" />
      <span role="cell">{name}</span>
      <span role="cell" className={styles.number}>
        {count(tokens)}
      </span>
      <span role="cell" className={styles.percent}>
        {part(tokens)}
      </span>
    </div>
  );
  return (
    <Section title="Context" about={`${count(total)} of ${count(max)} tokens · ${part(total)} full`}>
      <div className={styles.bar} aria-hidden="true">
        {shares.map(({ kind, name, tokens }) => tokens > 0 && <span key={name} data-share={kind} style={{ flexGrow: tokens }} />)}
        {free > 0 && <span data-share="free" style={{ flexGrow: free }} />}
        {buffer > 0 && <span data-share="buffer" style={{ flexGrow: buffer }} />}
      </div>
      <div role="table" aria-label="What the context holds, in tokens">
        {shares.map(({ kind, name, tokens }) => row(name, kind, name, tokens))}
        {row("free", "free", "Free", free)}
        {buffer > 0 && row("buffer", "buffer", "Kept free for summing up", buffer)}
      </div>
      <p className={styles.small}>
        {live ? "Counted by Claude Code now" : <>Claude Code gives no count now. This is its last, of <When at={at} /></>}, for {model}.
        {foldsAt !== null && ` At ${count(foldsAt)} tokens it sums the conversation up.`} Instructions are what stands before the conversation; those told in messages count as messages.
        {deferred > 0 && ` Tools loaded only when the agent looks for them, ${count(deferred)} tokens, are not in it.`}
      </p>
    </Section>
  );
}

/** A row that opens; `id` is its name among the folds. */
function Fold({ id, folds: { open, toggle }, head, children }: { id: string; folds: Folds; head: ReactNode; children: ReactNode }): ReactElement {
  const isOpen = open.has(id);
  return (
    <div className={styles.fold} data-open={isOpen || undefined}>
      <button type="button" className={styles.row} aria-expanded={isOpen} data-in-a-row="" onClick={() => toggle(id)}>
        <span className={styles.caret}>
          <CaretIcon />
        </span>
        {head}
      </button>
      {isOpen && <div className={styles.body}>{children}</div>}
    </div>
  );
}

function Part({ id, part, more, folds, onOpenFile }: { id: string; part: InsidePart; more?: ReactNode; folds: Folds; onOpenFile: (file: InsideFile) => void }): ReactElement {
  const [written, setWritten] = useState(false);
  const { title, from, file, changed, before, text, after, kind } = part;
  const around = (words: string): ReactNode => words.trim() !== "" && <div className={styles.around}>{words.trim()}</div>;
  return (
    <Fold
      id={id}
      folds={folds}
      head={
        <>
          <span className={styles.what}>
            <b>{title}</b>
            <span className={styles.from}>
              {from}
              {more}
            </span>
          </span>
          {file?.gone ? <span className={styles.badge}>not there now</span> : changed && <span className={styles.badge}>changed since</span>}
          <span className={styles.number}>{plural(text.length, "character")}</span>
        </>
      }
    >
      <div className={styles.acts}>
        {file && !file.gone && (
          <button type="button" className={styles.link} onClick={() => onOpenFile(file)}>
            Open the file{changed ? " as it is now" : ""}
          </button>
        )}
        {kind !== "state" && (
          <button type="button" className={styles.link} onClick={() => setWritten(!written)}>
            {written ? "Show as a document" : "Show as written"}
          </button>
        )}
      </div>
      {around(before)}
      {written || kind === "state" ? <pre className={styles.written}>{text}</pre> : kind === "directions" ? <DirectionsText text={text} /> : <DocumentText text={text} wrapped={kind === "file" || kind === "group"} />}
      {around(after)}
    </Fold>
  );
}

/** Files the switch in the settings kept from the agent. */
const KeptOut = ({ files }: { files: readonly InsideKeptOut[] }): ReactNode =>
  files.map(({ file: { path, shown }, from }) => (
    <div key={path} className={styles.still}>
      <span className={styles.what}>
        <b>{shown}</b>
        <span className={styles.from}>{from} · not given: your general instructions were off in Crew’s settings</span>
      </span>
    </div>
  ));

function Instructions({ known: { opening, told, own }, folds, onOpenFile }: { known: Known; folds: Folds; onOpenFile: (file: InsideFile) => void }): ReactElement {
  const all = [...(opening?.parts ?? []), ...told.flatMap(({ parts }) => parts)];
  const notes = own.notes.filter(({ tokens }) => tokens > 0);
  const partsOf = ({ section, at, replaces, parts, keptOut, without }: InsideTold): ReactNode => {
    const more = (
      <>
        {" · told "}
        <When at={at} />
        {replaces > 0 && `, in place of ${plural(replaces, "earlier one")}`}
        {without.length > 0 && ` · Crew keeps no copy of: ${without.join(", ")}`}
      </>
    );
    if (parts.length === 0)
      return (
        <div key={section} className={styles.still}>
          <span className={styles.what}>
            <b>{TAKEN[section] ?? section.replaceAll("_", " ")}</b>
            <span className={styles.from}>
              taken back <When at={at} />; it holds no more
            </span>
          </span>
        </div>
      );
    return (
      <Fragment key={section}>
        {parts.map((part, place) => (
          <Part key={place} id={`told/${section}/${place}`} part={part} more={more} folds={folds} onOpenFile={onOpenFile} />
        ))}
        <KeptOut files={keptOut} />
      </Fragment>
    );
  };
  return (
    <Section title="Instructions" about={all.length > 0 ? `${plural(all.length, "part")} · ${plural(sizeOf(all), "character")}, as the agent got them` : undefined}>
      {opening ? (
        <>
          <h4>
            When the conversation began, <When at={opening.at} />
          </h4>
          {own.preset && (
            <div className={styles.still}>
              <span className={styles.what}>
                <b>Claude Code’s own</b>
                <span className={styles.from}>how to work on code; Claude Code doesn’t give out the text</span>
              </span>
              <span className={styles.number}>{own.preset.tokens === null ? "size not told" : `${count(own.preset.tokens)} tokens, with the parts below`}</span>
            </div>
          )}
          {opening.parts.map((part, at) => (
            <Part key={at} id={`opening/${at}`} part={part} folds={folds} onOpenFile={onOpenFile} />
          ))}
          <KeptOut files={opening.keptOut} />
        </>
      ) : (
        <p className={styles.note}>This conversation began before Crew kept what an agent is given at the start. One that begins now shows it.</p>
      )}
      {(told.length > 0 || notes.length > 0) && <h4>In messages</h4>}
      {told.map(partsOf)}
      {notes.length > 0 && (
        <Fold
          id="notes"
          folds={folds}
          head={
            <>
              <span className={styles.what}>
                <b>Claude Code’s notes</b>
                <span className={styles.from}>put into messages by itself; it doesn’t give out the text</span>
              </span>
              <span className={styles.number}>{count(notes.reduce((sum, { tokens }) => sum + tokens, 0))} tokens</span>
            </>
          }
        >
          {notes.map(({ name, tokens }) => (
            <div key={name} className={styles.pair}>
              <span>{name.replaceAll("_", " ")}</span>
              <span className={styles.number}>{count(tokens)} tokens</span>
            </div>
          ))}
        </Fold>
      )}
    </Section>
  );
}

function Tools({ tools: { crew, commands, claude, skills }, folds }: { tools: Known["tools"]; folds: Folds }): ReactElement {
  const total = (crew?.length ?? 0) + commands.length + claude.length;
  const group = (name: string, list: readonly InsideTool[]): ReactNode =>
    list.length > 0 && (
      <>
        <h4>{name}</h4>
        {list.map((tool) => {
          const head = (
            <span className={styles.tool}>
              <code>{tool.name}</code>
              <span className={styles.from}>{tool.words}</span>
            </span>
          );
          const size = tool.tokens !== null && <span className={styles.number}>{count(tool.tokens)} tokens</span>;
          return tool.text === null ? (
            <div key={tool.name} className={styles.still}>
              {head}
              {size}
            </div>
          ) : (
            <Fold key={tool.name} id={`tool/${name}/${tool.name}`} folds={folds} head={<>{head}{size}</>}>
              <DocumentText text={tool.text} wrapped={false} />
            </Fold>
          );
        })}
      </>
    );
  return (
    <Section title="Tools" about={total > 0 ? count(total) : undefined}>
      {crew === null && <p className={styles.note}>This conversation began before Crew kept its list of tools.</p>}
      {group("Crew’s", crew ?? [])}
      {group("Crew’s commands, in its shell", commands)}
      {group("Claude Code’s", claude)}
      {skills.length > 0 && (
        <>
          <h4>Skills it can load</h4>
          <p className={styles.names}>{skills.join(", ")}</p>
        </>
      )}
    </Section>
  );
}

function Files({ files, onOpenFile }: { files: Known["files"]; onOpenFile: (file: InsideFile) => void }): ReactElement {
  return (
    <Section title="Files" about={files.length > 0 ? count(files.length) : undefined}>
      <p className={styles.note}>{files.length === 0 ? "None read with its reading tool yet." : "Read with its reading tool."} What it reads through its shell or a search is not listed.</p>
      {files.map((file) => (
        <div key={`${file.projectId}/${file.path}`} className={styles.file}>
          {file.gone ? (
            <span className={styles.path}>{file.shown}</span>
          ) : (
            <button type="button" className={styles.path} title={`Open ${file.shown}`} onClick={() => onOpenFile(file)}>
              {file.shown}
            </button>
          )}
          {file.gone && <span className={styles.badge}>not there now</span>}
          <span className={styles.number}>
            {file.times > 1 && `${count(file.times)} times${file.out > 0 && file.out < file.times ? `, ${count(file.out)} taken out` : ""} · `}
            <When at={file.at} /> · {file.out === file.times ? "taken out of the context" : file.tokens === null ? "size not told yet" : about(file.tokens)}
          </span>
        </div>
      ))}
    </Section>
  );
}

