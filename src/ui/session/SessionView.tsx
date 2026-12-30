// A session of the crew, read from its last line up and written to: the same in a popup of the Group Leader's screen and in
// a tab of the project. Where the reader is stays where it is, whatever opens or comes; at the end new lines are followed.

import type { HostClient } from "pomade-kit/sdk";
import { type KeyboardEvent, type ReactElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { MATE_LANE, type SessionAnswer, type SessionKey, type SessionLine as Line } from "../../engine/sessionApi";
import { inBackground } from "../core/log";
import { SESSION_OFF } from "../core/offWords";
import { Find } from "./Find";
import { Inside } from "./Inside";
import { callsThatRun, liveWords, plural } from "./heldLines";
import { isBlank, keptOf, nameOf } from "./kept";
import { Down } from "./marks";
import { partsOf } from "./parts";
import { InsideButton, SessionBox, Standing, useDrop } from "./SessionFoot";
import { cancelLine, stopTurn } from "./sessionCalls";
import { LiveLine, SessionLine } from "./SessionLine";
import { StatusLine } from "./StatusLine";
import styles from "./Session.module.css";
import { useSession } from "./useSession";
import { useWindowedRows } from "./windowedRows";

/** A line before it was drawn: one row of text and the space under it. */
const LINE_HIGH = 28;
/** This near its end, a reader is at it. */
const END_NEAR = 24;
const NO_LINES: readonly Line[] = [];
const waitsYet = (line: Line): boolean => line.kind === "sent" && line.waits === "queued";

export type SessionViewProps = {
  host: HostClient;
  sessionKey: SessionKey;
  /** Brings a card of the session's in front. */
  onShowCard?: ((cardId: string) => void) | undefined;
  /** Hears each answer about the session. */
  onAnswer?: (answer: SessionAnswer) => void;
};

/** Another session is another view. */
export const SessionView = (props: SessionViewProps): ReactElement => <View key={nameOf(props.sessionKey)} {...props} />;

function View({ host, sessionKey, onShowCard, onAnswer }: SessionViewProps): ReactElement {
  const [kept] = useState(() => keptOf(sessionKey));
  const { answer, held, silent, off, reload, earlier } = useSession(host, sessionKey, kept);
  // Of a crew that works in terminals now nothing is shown, and nothing can be said to it.
  const known = answer?.status === "ok" && !off ? answer : undefined;
  const who = sessionKey.lane === MATE_LANE ? "Group Leader" : "crewmate";
  const parts = useMemo(() => partsOf(host, sessionKey), [host, sessionKey]);
  const heard = useRef(onAnswer);
  heard.current = onAnswer;
  useEffect(() => {
    if (answer) heard.current?.(answer);
  }, [answer]);

  const lines = (off ? undefined : held?.lines) ?? NO_LINES;
  const working = known?.standing === "working";
  const settled = useMemo(() => lines.filter((line) => !waitsYet(line)), [lines]);
  const queued = useMemo(() => lines.filter(waitsYet), [lines]);
  const running = useMemo(() => callsThatRun(lines, working), [lines, working]);
  const live = liveWords(lines, known?.live ?? "");

  const [open, setOpen] = useState(kept.open);
  const wrap = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const atEnd = useRef(kept.top === undefined);
  const [news, setNews] = useState(false);
  const [finding, setFinding] = useState(false);
  const [inside, setInside] = useState(false);

  /** Only as much empty room below the lines as the place that is read needs. */
  const fitRoom = useCallback(() => {
    const [box, below] = [log.current, room.current];
    if (!box || !below) return;
    const without = box.scrollHeight - below.offsetHeight;
    const needs = Math.min(below.offsetHeight, Math.max(0, box.scrollTop + box.clientHeight - without));
    if (needs !== below.offsetHeight) below.style.height = `${needs}px`;
  }, []);
  const look = useCallback(
    (movedUp: boolean) => {
      const box = log.current;
      if (!box || box.clientHeight === 0) return;
      fitRoom();
      atEnd.current = !movedUp && box.scrollHeight - box.scrollTop - box.clientHeight <= END_NEAR;
      kept.top = atEnd.current ? undefined : box.scrollTop;
      wrap.current?.toggleAttribute("data-under", box.scrollTop > 0);
      if (atEnd.current) setNews(false);
    },
    [fitRoom, kept],
  );
  const rows = useWindowedRows({ scroller: log, list, keys: useMemo(() => settled.map(({ id }) => id), [settled]), estimate: LINE_HIGH, all: finding, follow: () => atEnd.current, measured: kept.heights, onScroll: look });
  const { sync } = rows;

  /** The place that is kept through what is drawn next: a row, and where its top was. */
  const holds = useRef<{ id: string; top: number; high: number }>(undefined);
  const hold = useCallback((id: string) => {
    const box = log.current;
    const row = box?.querySelector(`[data-line="${CSS.escape(id)}"]`);
    if (!box || !row) return;
    holds.current = { id, top: row.getBoundingClientRect().top, high: box.scrollHeight };
    atEnd.current = false;
    // Room for the place while less is drawn below it; what is not needed goes at once.
    if (room.current && box.scrollTop > 0) room.current.style.height = `${box.clientHeight}px`;
  }, []);
  useLayoutEffect(() => {
    const [box, was] = [log.current, holds.current];
    if (!box || !was) return;
    const row = box.querySelector(`[data-line="${CSS.escape(was.id)}"]`);
    if (row) {
      holds.current = undefined;
      box.scrollTop += row.getBoundingClientRect().top - was.top;
    } else {
      // It is too far down to be drawn yet: as far as is known of the lines that came above it.
      box.scrollTop += box.scrollHeight - was.high;
      was.high = box.scrollHeight;
    }
    look(false);
    sync();
  });
  // Where it was left, once its lines are there.
  const returned = useRef(kept.top === undefined);
  useLayoutEffect(() => {
    const [box, { top }] = [log.current, kept];
    if (returned.current || !box || settled.length === 0) return;
    returned.current = true;
    if (top !== undefined) box.scrollTop = top;
    look(false);
    sync();
  });
  const toggle = useCallback(
    (id: string, line = id) => {
      hold(line);
      setOpen((old) => {
        const next = new Set(old);
        if (!next.delete(id)) next.add(id);
        return (kept.open = next);
      });
    },
    [hold, kept],
  );

  const last = lines.at(-1)?.id;
  const seenLast = useRef(last);
  useEffect(() => {
    if (seenLast.current !== undefined && !atEnd.current) setNews(true);
    seenLast.current = last;
  }, [last, live]);
  const toEnd = () => {
    const box = log.current;
    if (!box) return;
    if (room.current) room.current.style.height = "0px";
    atEnd.current = true;
    box.scrollTop = box.scrollHeight;
    sync();
    setNews(false);
  };

  // At once: on a smooth way there, lines that are measured push the place away from the start again.
  const toStart = () => {
    const box = log.current;
    if (!box) return;
    box.scrollTop = 0;
    look(true);
    sync();
  };

  const [stopping, setStopping] = useState(false);
  const [problem, setProblem] = useState<string>();
  // A line that was queued starts the next turn at once: only the log tells then that the last one was stopped.
  const lastStop = useMemo(() => lines.filter(({ kind }) => kind === "stopped").at(-1)?.id, [lines]);
  useEffect(() => setStopping(false), [working, lastStop]);
  const canStop = working && who === "crewmate";
  const stop = () => {
    if (!canStop || stopping) return;
    setStopping(true);
    setProblem(undefined);
    void stopTurn(host, sessionKey).then((refused) => {
      if (refused !== undefined) setStopping(false);
      setProblem(refused);
      reload();
    });
    field.current?.focus({ preventScroll: true });
  };

  /** The queued lines that are being cancelled; each leaves the log once it is. */
  const [cancelling, setCancelling] = useState<ReadonlySet<string>>(new Set());
  const gives = useRef<((words: string) => void) | undefined>(undefined);
  const cancel = useCallback(
    (id: string) => {
      setCancelling((old) => new Set(old).add(id));
      setProblem(undefined);
      void cancelLine(host, sessionKey, id).then((said) => {
        if ("text" in said) {
          // A view that has gone from the screen meanwhile finds the words when it is back.
          if (gives.current) gives.current(said.text);
          else if (isBlank(kept)) kept.draft = said.text;
        } else {
          setProblem(said.reason);
          setCancelling((old) => new Set([...old].filter((each) => each !== id)));
        }
        reload();
      });
      field.current?.focus({ preventScroll: true });
    },
    [host, sessionKey, kept, reload],
  );

  const toEdges = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    if (event.key === "Home") toStart();
    else toEnd();
  };

  const takes = useRef<((files: File[]) => void) | undefined>(undefined);
  const writes = known !== undefined && known.standing !== "closed";
  const drop = useDrop(writes ? (files) => takes.current?.(files) : undefined);
  // A view that comes on the screen has the keyboard; a closed one is read with it.
  const isThere = known !== undefined;
  const takeKeys = useCallback(() => {
    // Lines that were not reached with Tab show no ring.
    if (!field.current && log.current) log.current.dataset.quiet = "";
    (field.current ?? log.current)?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (isThere) takeKeys();
  }, [isThere, takeKeys]);

  const closeInside = useCallback(() => {
    setInside(false);
    // Once it can be reached again.
    requestAnimationFrame(takeKeys);
  }, [takeKeys]);

  const showLink = useCallback((url: string) => inBackground(host.tabs.openLink({ url, ...(known?.project ? { projectId: known.project.id } : {}) }), "the link was not opened"), [host, known?.project]);
  const cardsRead = JSON.stringify([known?.cards, known?.change]);
  const { cards, change } = useMemo(() => {
    const [read, offered] = JSON.parse(cardsRead) as [NonNullable<typeof known>["cards"] | null, NonNullable<typeof known>["change"]];
    return { cards: read ?? [], change: offered ?? null };
  }, [cardsRead]);
  const showCard = useRef(onShowCard);
  showCard.current = onShowCard;
  const canShow = onShowCard !== undefined;
  const onCard = useMemo(() => (canShow ? (cardId: string) => showCard.current?.(cardId) : undefined), [canShow]);
  const draw = (line: Line): ReactElement => (
    <div key={line.id} ref={waitsYet(line) ? undefined : rows.rowRef(line.id)} className={styles.row} data-line={line.id} data-kind={line.kind}>
      <SessionLine line={line} parts={parts} running={running.has(line.id)} open={open} onToggle={toggle} cards={cards} change={change} onShowCard={onCard} onOpenLink={showLink} cancelling={line.kind === "sent" && line.cancel !== undefined && cancelling.has(line.cancel)} onCancel={cancel} />
    </div>
  );
  const note =
    lines.length > 0 || live !== ""
      ? undefined
      : off
        ? SESSION_OFF
        : answer?.status === "missing"
        ? "This session is not here any more."
        : known?.lines === "unread"
          ? `This ${who}’s session could not be read.`
          : known
            ? "No session lines to show yet."
            : silent
              ? "Crew’s background part does not answer. Asking again…"
              : undefined;

  return (
    <section
      className={styles.session}
      aria-label="Session"
      onKeyDown={(event: KeyboardEvent) => {
        if (inside) return;
        if (event.key.toLowerCase() === "f" && event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
          event.preventDefault();
          setFinding(true);
          return;
        }
        if (event.key.toLowerCase() !== "c" || !event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !canStop) return;
        event.preventDefault();
        stop();
      }}
      {...drop.on}
    >
      {inside && <Inside host={host} sessionKey={sessionKey} who={who} onClose={closeInside} />}
      <div ref={wrap} className={styles.place} inert={inside}>
        <div ref={log} className={styles.log} role="log" tabIndex={0} aria-label={`The ${who}'s session`} onKeyDown={toEdges} onBlur={({ currentTarget }) => void delete currentTarget.dataset.quiet}>
          {!off && held && held.from > 0 && (
            <div className={`${styles.row} ${styles.note}`}>
              {plural(held.from, "earlier line")}
              {held.from > held.oldest && (
                <span className={styles.foldPlace}>
                  {" · "}
                  <button
                    type="button"
                    className={styles.fold}
                    data-in-a-row=""
                    onClick={() => {
                      const first = lines[0]?.id;
                      inBackground(earlier(() => first !== undefined && hold(first)), "the earlier lines were not read");
                      log.current?.focus({ preventScroll: true });
                    }}
                  >
                    Show earlier
                  </button>
                </span>
              )}
            </div>
          )}
          {note !== undefined && <div className={styles.note}>{note}</div>}
          <div ref={list}>
            {rows.before > 0 && <div aria-hidden="true" style={{ height: rows.before }} />}
            {settled.slice(rows.start, rows.end).map(draw)}
            {rows.after > 0 && <div aria-hidden="true" style={{ height: rows.after }} />}
          </div>
          {live !== "" && (
            <div className={styles.row}>
              <LiveLine words={live} />
            </div>
          )}
          {queued.map(draw)}
          <div ref={room} aria-hidden="true" />
        </div>
        {finding && (
          <Find
            log={log}
            version={lines}
            onClose={() => {
              setFinding(false);
              takeKeys();
            }}
          />
        )}
        {news && (
          <button type="button" className={styles.new}
            onClick={() => {
              toEnd();
              field.current?.focus({ preventScroll: true });
            }}
          >
            New lines <Down />
          </button>
        )}
      </div>
      {known && (
        <footer className={styles.foot} inert={inside}>
          {known.standing === "closed" ? (
            <>
              <div className={styles.closed}>
                <span>{who === "crewmate" ? "This task is closed; its session reads as it ran." : "This conversation has ended; it reads as it ran."}</span>
                <InsideButton onPress={() => setInside(true)} />
              </div>
              <div className={styles.under}>
                <StatusLine host={host} agent={known.agent} />
              </div>
            </>
          ) : (
            <>
              <Standing is={known.standing} since={known.since} stopping={stopping} onStop={canStop ? stop : undefined} onInside={() => setInside(true)} onShowCard={onShowCard && known.waitingCard !== null ? () => known.waitingCard !== null && onShowCard(known.waitingCard) : undefined} />
              <SessionBox status={<StatusLine host={host} agent={known.agent} />} host={host} sessionKey={sessionKey} kept={kept} who={who} working={working} field={field} over={drop.over} takes={takes} gives={gives} problem={problem} onSent={reload} />
            </>
          )}
        </footer>
      )}
    </section>
  );
}
