// What takes the middle: a conversation, a request with its way, and what was said earlier.

import { Fragment, type ReactElement, type ReactNode, type UIEvent, type WheelEvent, useCallback, useEffect, useLayoutEffect, useRef } from "react";

import type { ConversationWhole, FirstMateAnswer, GroupLine, RequestLine, RequestWhole } from "../../firstMate/api";
import { Button } from "../core/Button";
import { fullTime, shortTime } from "../core/time";
import { useNow } from "../core/useNow";
import { DocumentText, PlainWords } from "../session/DocumentText";
import { FileChip } from "../session/SessionLine";
import { CloseIcon, GroupIcon, GroupName, NumberLink, PickGroup, SentFile, StopsWorkQuestion, TakenAs, Tool, Words } from "./parts";
import parts from "./parts.module.css";
import styles from "./Sheet.module.css";
import type { OpenGroup } from "./Side";
import { isOut, type Kind, numberOf, stateOf, together, wayOf } from "./standing";
import type { Outgoing } from "./useSends";
import type { Sure } from "./useStopsWork";

export function Sheet({ name, head, tools, onClose, grows = false, children }: { name: string; head: ReactNode; tools?: ReactNode; onClose: () => void; grows?: boolean; children: ReactNode }): ReactElement {
  return (
    <section className={styles.sheet} data-grows={grows || undefined} aria-label={name}>
      <header>
        {head}
        <span className={styles.sheetTools}>
          {tools}
          <Tool label="Close" onPress={onClose}>
            <CloseIcon />
          </Tool>
        </span>
      </header>
      {children}
    </section>
  );
}

/** What the Owner opened is not there any more, or is still read. */
export const Unread = ({ kind, missing, onClose }: { kind: Kind; missing: boolean; onClose: () => void }): ReactElement => (
  <Sheet name={kind === "request" ? "Request" : "Conversation"} onClose={onClose} head={<h2>{kind === "request" ? "Request" : "Conversation"}</h2>}>
    <div className={styles.request}>{missing && <p className={styles.nothing}>It is not there any more.</p>}</div>
  </Sheet>
);

/** What the Owner changed in a draft; `left` are the ids of the files that don't go along. */
export type DraftEdit = { text?: string; groupId?: string; left?: string[]; refusal?: string };
type Draft = NonNullable<ConversationWhole["draft"]>;
export type DraftProps = {
  edit: DraftEdit;
  busy: boolean;
  onChange: (edit: DraftEdit) => void;
  onSend: (text: string, groupId: string) => void;
  onDrop: () => void;
};

function DraftCard({ draft, number, groups, edit, busy, onChange, onSend, onDrop }: DraftProps & { draft: Draft; number: string; groups: readonly GroupLine[] }): ReactElement {
  const field = useRef<HTMLTextAreaElement>(null);
  const text = edit.text ?? draft.text;
  const to = groups.find(({ id }) => id === (edit.groupId ?? draft.groupId));
  const files = (draft.files ?? []).filter(({ id }) => !edit.left?.includes(id));
  const send = to && !busy && (text.trim() !== "" || files.length > 0) ? () => onSend(text, to.id) : undefined;
  useEffect(() => {
    // Not from under the Owner who writes already.
    const at = document.activeElement;
    if (!(at instanceof HTMLTextAreaElement) || at.value === "") field.current?.focus({ preventScroll: true });
  }, []);
  return (
    <form
      className={styles.draft}
      aria-label="Request to send"
      onSubmit={(event) => {
        event.preventDefault();
        send?.();
      }}
    >
      <textarea
        ref={field}
        rows={2}
        aria-label="The request’s text"
        value={text}
        onChange={({ target }) => {
          const { refusal: _said, ...rest } = edit;
          onChange({ ...rest, text: target.value });
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!event.repeat) send?.();
        }}
      />
      {files.length > 0 && (
        <div className={styles.sentFiles}>
          {files.map((file) => (
            <SentFile key={file.id} file={file}>
              <button type="button" aria-label={`Take away ${file.name}`} title="Take away" data-in-a-row="" onClick={() => onChange({ ...edit, left: [...(edit.left ?? []), file.id] })}>
                ×
              </button>
            </SentFile>
          ))}
        </div>
      )}
      <footer>
        <span>To</span>
        <PickGroup
          groups={groups}
          label={
            to ? (
              <>
                <GroupIcon icon={to.icon} /> {to.name}
              </>
            ) : (
              "Choose a group"
            )
          }
          onPick={(groupId) => onChange({ ...edit, groupId })}
        />
        <span className={parts.gap} />
        <Button size="small" look="ghost" onPress={busy ? undefined : onDrop}>
          Not now
        </Button>
        <Button size="small" look="primary" onPress={send} hint={to ? undefined : "Choose a group first"}>
          Send
        </Button>
      </footer>
      {edit.refusal !== undefined && (
        <small data-bad="" role="alert">
          {edit.refusal}
        </small>
      )}
      <small>
        {to ? to.name : "The group"} can read {number} too.
      </small>
    </form>
  );
}

export type ConversationProps = {
  conversation: ConversationWhole;
  /** The Owner's messages that are on their way to it. */
  outgoing: readonly Outgoing[];
  groups: readonly GroupLine[];
  requests: readonly RequestLine[];
  busy: boolean;
  /** The First Mate is off: nothing goes out, and nothing is written down. */
  off: boolean;
  draft: DraftProps;
  onClose: () => void;
  onSwitch: () => void;
  onDraft: () => void;
};

/** From here on the end is no longer in front, and what comes does not move the page. */
const NEAR_END = 60;

export function ConversationView({ conversation, outgoing, groups, requests, busy, off, draft: draftProps, onClose, onSwitch, onDraft }: ConversationProps): ReactElement {
  const { id, title, messages, draft, drafting, answering } = conversation;
  const number = numberOf("conversation", conversation);
  const scroll = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const coming = outgoing.filter(({ message }) => message === undefined || !messages.some((each) => each.id === message));
  const thinks = answering === true || drafting === true || coming.length > 0;
  const length = `${id}/${messages.length}/${messages.filter(({ reply }) => reply !== undefined).length}/${coming.length}/${draft?.id ?? ""}/${thinks}`;
  useLayoutEffect(() => {
    const box = scroll.current;
    if (box && (atEnd.current || coming.length > 0)) box.scrollTop = box.scrollHeight;
  }, [length, coming.length]);

  type Entry = { key: string; at: number; line: ReactElement };
  const entries: Entry[] = messages.flatMap(({ id: key, at, text, files, reply, changed }) => [
    {
      key,
      at,
      line: (
        <li data-who="you" title={fullTime(at)}>
          {text.trim() !== "" && (
            <p>
              <Words text={text} />
            </p>
          )}
          {files && files.length > 0 && (
            <div className={styles.sentFiles}>
              {files.map((file) => (
                <SentFile key={file.id} file={file} />
              ))}
            </div>
          )}
        </li>
      ),
    },
    ...(reply === undefined
      ? []
      : [
          {
            key: `${key}/reply`,
            at,
            line: (
              <li data-who="mate">
                <PlainWords value={(words) => <Words text={words} />}>
                  <DocumentText text={reply} wrapped={false} />
                </PlainWords>
                {changed && changed.length > 0 && <p className={styles.wentOut}>Changed {changed.join(" and ")}</p>}
              </li>
            ),
          },
        ]),
  ]);
  for (const ref of conversation.requests) {
    const sent = requests.find((each) => each.id === ref.id);
    const at = sent?.at ?? 0;
    const line = (
      <li data-who="mate">
        <p className={styles.wentOut}>
          Sent as{" "}
          <NumberLink kind="request" number={ref.number}>
            {numberOf("request", ref)}
          </NumberLink>
          {sent?.to && (
            <>
              {" "}
              to <GroupName groups={groups} {...sent.to} />
            </>
          )}
          {sent && `, ${stateOf(sent).words}`}
        </p>
      </li>
    );
    const after = sent ? entries.findIndex((each) => each.at > at) : -1;
    entries.splice(after < 0 ? entries.length : after, 0, { key: ref.id, at, line });
  }
  const isFresh = messages.length === 1 && !draft && !drafting && conversation.requests.length === 0 && coming.length === 0;
  return (
    <Sheet
      name={`Conversation: ${title}`}
      grows
      onClose={onClose}
      head={
        <h2 title={title}>
          <code className={parts.num}>{number}</code>
          {title}
        </h2>
      }
      tools={
        isFresh ? (
          <TakenAs as="conversation" onSwitch={off ? undefined : onSwitch} />
        ) : (
          <Button size="small" onPress={draft || drafting || busy || off ? undefined : onDraft} hint="The First Mate writes it down; you change and send it">
            Make a request
          </Button>
        )
      }
    >
      <div
        ref={scroll}
        className={styles.thread}
        tabIndex={-1}
        onScroll={({ currentTarget: box }: UIEvent<HTMLDivElement>) => {
          atEnd.current = box.scrollTop + box.clientHeight >= box.scrollHeight - NEAR_END;
        }}
      >
        <ol aria-live="polite">
          {entries.map(({ key, line }) => (
            <Fragment key={key}>{line}</Fragment>
          ))}
          {coming.map(({ key, text, files }) => (
            <li key={key} data-who="you">
              {text !== "" && <p>{text}</p>}
              {files.length > 0 && (
                <div className={styles.sentFiles}>
                  {files.map((each) => (
                    <FileChip key={each.id} name={each.name} bytes={each.file.size} sign={each.src === undefined ? undefined : <img src={each.src} alt="" />} />
                  ))}
                </div>
              )}
            </li>
          ))}
          {draft && (
            <li data-who="mate">
              <p>{draft.text === "" ? "I could not write it down. Write it here, then send it." : "I wrote it down. Change what you like, then send it."}</p>
              <DraftCard key={draft.id} draft={draft} number={number} groups={groups} {...draftProps} />
            </li>
          )}
          {thinks && (
            <li data-who="mate" className={styles.dots} aria-label="The First Mate thinks">
              <i />
              <i />
              <i />
            </li>
          )}
        </ol>
      </div>
    </Sheet>
  );
}

export type RequestProps = {
  request: RequestWhole;
  groups: readonly GroupLine[];
  /** The conversation it was written in. */
  fromTitle: string | undefined;
  sure: Sure | undefined;
  busy: boolean;
  onClose: () => void;
  onMention: () => void;
  onCallBack: () => void;
  /** Undefined while the First Mate is off. */
  onElsewhere: ((groupId: string) => void) | undefined;
  onGroup: OpenGroup;
};

export function RequestView({ request, groups, fromTitle, sure, busy, onClose, onMention, onCallBack, onElsewhere, onGroup }: RequestProps): ReactElement {
  const now = useNow();
  const { words, files, to, from, asked, tasks } = request;
  const number = numberOf("request", request);
  const state = stateOf(request);
  const canGo = isOut(request) && !busy;
  const ended = tasks.filter(({ outcome }) => outcome !== undefined);
  const time = (at: number) => (
    <time dateTime={new Date(at).toISOString()} title={fullTime(at)}>
      {shortTime(at, now)}
    </time>
  );
  return (
    <Sheet
      name={`Request ${number}`}
      onClose={onClose}
      head={
        <h2 className={styles.brief}>
          <code className={parts.num}>{number}</code>
          <span className={parts.state} data-state={state.is}>
            {state.words}
          </span>
        </h2>
      }
      tools={
        <>
          {canGo && to && <PickGroup look="ghost" groups={groups.filter(({ id }) => id !== to.id)} label="Send elsewhere" onPick={onElsewhere} />}
          {canGo && (
            <Button size="small" look="ghost" onPress={onCallBack}>
              Call back
            </Button>
          )}
          <Button size="small" hint="Puts its number into your message" onPress={onMention}>
            Mention
          </Button>
        </>
      }
    >
      <div className={styles.request}>
        {sure && (
          <div className={styles.sureBox}>
            <StopsWorkQuestion who={to ? <GroupName groups={groups} {...to} /> : "The group"} tasks={sure.tasks} onStop={sure.go} onLeave={sure.leave} />
          </div>
        )}
        {words.trim() !== "" && (
          <p className={styles.asked}>
            <Words text={words} />
          </p>
        )}
        {files && files.length > 0 && (
          <div className={styles.sentFiles}>
            {files.map((file) => (
              <SentFile key={file.id} file={file} />
            ))}
          </div>
        )}
        {from && (
          <p className={styles.fromTalk}>
            From the conversation{" "}
            <NumberLink kind="conversation" number={from.number}>
              {numberOf("conversation", from)}
            </NumberLink>{" "}
            {fromTitle}
          </p>
        )}
        {ended.length > 0 && (
          <>
            <h3>Outcome</h3>
            {ended.map(({ id, key, groupId, outcome }) => (
              <p key={id}>
                {outcome}{" "}
                <button type="button" className={parts.link} title="Opens the task’s group" onClick={({ currentTarget }) => onGroup(groupId, currentTarget.getBoundingClientRect())}>
                  {key}
                </button>
              </p>
            ))}
          </>
        )}
        {asked.length > 0 && (
          <>
            <h3>Messages</h3>
            <ul className={styles.said}>
              {asked.map(({ why, at, answer }) => (
                <Fragment key={at}>
                  <li>
                    <b>First Mate</b>
                    {time(at)}
                    <p>{why}</p>
                  </li>
                  {answer && (
                    <li>
                      <b>You</b>
                      {time(answer.at)}
                      <p>{answer.words ?? (answer.files ? `Added ${answer.files.join(", ")}` : answer.to === undefined ? "" : <GroupName groups={groups} id={groups.find(({ name }) => name === answer.to)?.id ?? ""} name={answer.to} />)}</p>
                    </li>
                  )}
                </Fragment>
              ))}
            </ul>
          </>
        )}
        <h3>Its way</h3>
        <ol className={styles.way}>
          {wayOf(request).map(({ at, before, group, after, quote, notes }, index) => (
            <li key={index}>
              {at === undefined ? <span /> : time(at)}
              <span>
                {before !== undefined && <Words text={before} />}
                {before !== undefined && group && " "}
                {group && <GroupName groups={groups} {...group} />}
                {after !== undefined && ` ${after}`}
                {quote !== undefined && <q>{quote}</q>}
                {notes?.map((note) => (
                  <small key={note}>{note}</small>
                ))}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}

/** Scrolling past its end closes it, but not with the push that opened it. */
const PUSH = 12;
const OPENED_MS = 700;

export function Earlier({ data: { requests, conversations }, onOpen, onClose }: { data: Pick<FirstMateAnswer, "requests" | "conversations">; onOpen: (kind: Kind, id: string) => void; onClose: () => void }): ReactElement {
  const now = useNow();
  const scroll = useRef<HTMLDivElement>(null);
  const openedAt = useRef(0);
  useLayoutEffect(() => {
    openedAt.current = performance.now();
    const box = scroll.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, []);
  const down = useCallback(
    ({ deltaY }: WheelEvent) => {
      const box = scroll.current;
      if (box && deltaY > PUSH && box.scrollTop + box.clientHeight >= box.scrollHeight - 1 && performance.now() - openedAt.current > OPENED_MS) onClose();
    },
    [onClose],
  );
  const all = together(requests, conversations, { request: (line) => `${line.to?.name ?? "no group"}, ${stateOf(line).words}`, conversation: () => "conversation" }).reverse();
  return (
    <Sheet name="Earlier" grows onClose={onClose} head={<h2>Earlier</h2>}>
      <div ref={scroll} className={styles.thread} onWheel={down}>
        <ul className={styles.earlier}>
          {all.map(({ kind, id, number, words, at, tail }) => (
            <li key={id}>
              <button type="button" className={parts.item} onClick={() => onOpen(kind, id)}>
                <span className={parts.itemWords}>{words}</span>
                <span className={parts.itemMeta}>
                  <code className={parts.num}>{number}</code>
                  <span>{shortTime(at, now)}</span>
                  <span>{tail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
