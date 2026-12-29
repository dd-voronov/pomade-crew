// The two corners at the right: how the groups stand, and what was asked for and talked over. Folded, each is a small
// line; unfolded, half of the side, or all of it while the other one is folded.

import { type MouseEvent, type ReactElement, type ReactNode, useRef } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { ConversationLine, FirstMateAnswer, GroupLine, RequestLine } from "../../firstMate/api";
import { shortTime } from "../core/time";
import { useNow } from "../core/useNow";
import { plural } from "../session/heldLines";
import { CircleIcon, CloseIcon, FoldIcon, GroupIcon, KindWord, TallIcon, Tool } from "./parts";
import parts from "./parts.module.css";
import styles from "./Side.module.css";
import { atWork, type Kind, needing, notRunning, numberOf, projectOf, questionsIn, quiet, stateOf, wordsOf } from "./standing";

export type OpenGroup = (groupId: string, from: DOMRect, cardId?: string) => void;

const Dot = (): ReactElement => (
  <i className={styles.sep} aria-hidden="true">
    ·
  </i>
);

/** Shows all that waits around the First Mate; there only when something does. */
export function CircleButton({ groups, on, onPress, small = false }: { groups: readonly GroupLine[]; on: boolean; onPress: () => void; small?: boolean }): ReactElement | null {
  const count = groups.reduce((sum, { cards }) => sum + cards.length, 0);
  if (count === 0) return null;
  return (
    <button type="button" className={styles.corner} aria-pressed={on} aria-label={`Show the ${plural(count, "card")} that ${count === 1 ? "waits" : "wait"} around the First Mate`} title="Show what waits, around the First Mate" onClick={onPress}>
      <CircleIcon />
      {small ? count : plural(count, "card")}
    </button>
  );
}

/** `news` counts up each time a group begins to need the Owner. */
export function GroupsLine({ groups, news, onOpen }: { groups: readonly GroupLine[]; news: number; onOpen: () => void }): ReactElement {
  const needs = needing(groups).length;
  const works = atWork(groups).length;
  return (
    <button type="button" id="groups-line" className={styles.corner} aria-expanded="false" title="Open Groups" onClick={onOpen}>
      <span>Groups</span>
      <Dot />
      {needs > 0 && (
        <b key={news} className={styles.needs} data-news={news > 0 || undefined}>
          {needs} {needs === 1 ? "needs" : "need"} you
        </b>
      )}
      {needs > 0 && works > 0 && <Dot />}
      {works > 0 && <span>{works} working</span>}
      {needs + works === 0 && <span>all quiet</span>}
    </button>
  );
}

export function ListsLine({ data, onOpen }: { data: Pick<FirstMateAnswer, "requests" | "sorting">; onOpen: () => void }): ReactElement {
  const onTheWay = data.requests.filter((request) => stateOf(request).is === "on-its-way").length;
  const asks = questionsIn(data).filter(({ is }) => is !== "waits").length;
  return (
    <button type="button" id="lists-line" className={styles.corner} aria-expanded="false" title="Open Requests and Conversations" onClick={onOpen}>
      <span>Requests</span>
      {asks > 0 && (
        <>
          <Dot />
          <b className={styles.needs}>
            {asks} {asks === 1 ? "asks" : "ask"} you
          </b>
        </>
      )}
      {onTheWay > 0 && (
        <>
          <Dot />
          <span>
            {onTheWay} on {onTheWay === 1 ? "its" : "their"} way
          </span>
        </>
      )}
    </button>
  );
}

/** `over`: it lies over the middle, in a narrow place. */
export type Frame = { tall: boolean; onTall: (() => void) | undefined; onFold: () => void; over: boolean };

function Side({ which, name, head, tools, tall, onTall, onFold, over, children }: Frame & { which: "groups" | "lists"; name: string; head: ReactNode; tools?: ReactNode; children: ReactNode }): ReactElement {
  return (
    <section className={styles.side} data-which={which} data-tall={tall || undefined} aria-label={name}>
      <header>
        {head}
        <span className={styles.sideTools}>
          {tools}
          {onTall && (
            <Tool label={tall ? "Back to half the side" : "Stretch to the whole side"} onPress={onTall}>
              <TallIcon back={tall} />
            </Tool>
          )}
          <Tool id={`${which}-fold`} label={`Fold ${name}`} onPress={onFold}>
            {over ? <CloseIcon /> : <FoldIcon />}
          </Tool>
        </span>
      </header>
      <div className={styles.sideBody}>{children}</div>
    </section>
  );
}

/** Of a group's cards, so many stand in the panel. */
const CARDS = 2;

export function GroupsPanel({ groups, circle, onGroup, ...frame }: Frame & { groups: readonly GroupLine[]; circle: ReactNode; onGroup: OpenGroup }): ReactElement {
  const now = useNow();
  const [waits, works, broken, rest] = [needing(groups), atWork(groups), notRunning(groups), quiet(groups)];
  const opens = ({ id, name }: GroupLine) => ({ title: `Open ${name}’s Group Leader`, onClick: ({ currentTarget }: MouseEvent) => onGroup(id, currentTarget.getBoundingClientRect()) });
  return (
    <Side {...frame} which="groups" name="Groups" head={<h2>Groups</h2>} tools={circle}>
      {waits.length > 0 && <h3>Need you</h3>}
      <ul>
        {waits.map((group) => (
          <li key={group.id} className={styles.group}>
            <button type="button" className={styles.groupName} {...opens(group)}>
              <GroupIcon icon={group.icon} />
              <b>{group.name}</b>
              {group.cards.length > CARDS && <small>+{group.cards.length - CARDS} more</small>}
            </button>
            {group.cards.slice(0, CARDS).map((card) => {
              const project = projectOf({ card, group });
              return (
                <button key={card.id} type="button" className={styles.wait} title={`${card.title} · ${project === undefined ? "" : `${project}, `}since ${shortTime(card.when, now)}`} onClick={({ currentTarget }) => onGroup(group.id, currentTarget.getBoundingClientRect(), card.id)}>
                  <KindWord kind={card.kind} />
                  <span>{withoutCodeMarks(card.title)}</span>
                </button>
              );
            })}
          </li>
        ))}
      </ul>
      {works.length > 0 && <h3>At work</h3>}
      <ul>
        {works.map((group) => (
          <li key={group.id} className={styles.group}>
            <button type="button" className={styles.groupWhole} {...opens(group)}>
              <span className={styles.groupName}>
                <GroupIcon icon={group.icon} />
                <b>{group.name}</b>
                <small>{plural(group.working.length, "task")}</small>
              </span>
              <span className={styles.doing}>{group.working.map(({ title }) => withoutCodeMarks(title)).join(", ")}</span>
            </button>
          </li>
        ))}
      </ul>
      {broken.length > 0 && <h3>Not running</h3>}
      <ul>
        {broken.map((group) => (
          <li key={group.id} className={styles.group}>
            <button type="button" className={styles.groupWhole} {...opens(group)}>
              <span className={styles.groupName}>
                <GroupIcon icon={group.icon} />
                <b>{group.name}</b>
              </span>
              <span className={styles.doing} data-bad="" title={group.reason}>
                {group.reason ?? "It could not start."}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {rest.length > 0 && <h3>Quiet</h3>}
      <div className={styles.rest}>
        {rest.map((group) => (
          <button key={group.id} type="button" {...opens(group)}>
            <GroupIcon icon={group.icon} />
            {group.name}
          </button>
        ))}
      </div>
    </Side>
  );
}

export type Tab = "requests" | "conversations";
const TABS = [
  ["requests", "Requests"],
  ["conversations", "Conversations"],
] as const;

export type ListsPanelProps = Frame & {
  requests: readonly RequestLine[];
  conversations: readonly ConversationLine[];
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** The id of the one that is open. */
  lit: string | undefined;
  onOpen: (kind: Kind, id: string) => void;
};

export function ListsPanel({ requests, conversations, tab, onTab, lit, onOpen, ...frame }: ListsPanelProps): ReactElement {
  const now = useNow();
  const tabs = useRef<HTMLDivElement>(null);
  const heads = (
    <div
      ref={tabs}
      className={parts.tabs}
      role="tablist"
      aria-label="Lists"
      onKeyDown={({ key }) => {
        if (key !== "ArrowLeft" && key !== "ArrowRight") return;
        const next = tab === "requests" ? "conversations" : "requests";
        onTab(next);
        tabs.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus();
      }}
    >
      {TABS.map(([id, name]) => (
        <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="lists-body" tabIndex={tab === id ? 0 : -1} onClick={() => onTab(id)}>
          {name}
        </button>
      ))}
    </div>
  );
  return (
    <Side {...frame} which="lists" name="Requests and Conversations" head={heads}>
      <div id="lists-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <ul>
          {tab === "requests" &&
            requests.map((request) => {
              const words = wordsOf(request);
              const state = stateOf(request);
              return (
                <li key={request.id}>
                  <button type="button" className={parts.item} aria-current={lit === request.id || undefined} title={words} onClick={() => onOpen("request", request.id)}>
                    <span className={parts.itemWords}>{words}</span>
                    <span className={parts.itemMeta}>
                      <code className={parts.num}>{numberOf("request", request)}</code>
                      <span>{request.to?.name ?? (state.is === "called-back" ? "no group" : "no group yet")}</span>
                      <span className={parts.state} data-state={state.is}>
                        {state.words}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          {tab === "conversations" &&
            conversations.map((conversation) => (
              <li key={conversation.id}>
                <button type="button" className={parts.item} aria-current={lit === conversation.id || undefined} title={conversation.title} onClick={() => onOpen("conversation", conversation.id)}>
                  <span className={parts.itemWords}>{conversation.title}</span>
                  <span className={parts.itemMeta}>
                    <code className={parts.num}>{numberOf("conversation", conversation)}</code>
                    <span>{shortTime(conversation.at, now)}</span>
                    {conversation.requests.length > 0 && (
                      <span className={parts.state} title="A request came from it">
                        → {conversation.requests.map((each) => numberOf("request", each)).join(", ")}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
        </ul>
        {(tab === "requests" ? requests : conversations).length === 0 && <p className={styles.nothing}>{tab === "requests" ? "What you ask for is kept here." : "Longer talks are kept here."}</p>}
      </div>
    </Side>
  );
}
