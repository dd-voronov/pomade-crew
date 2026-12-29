// The screen of a group's leader: the crew, what waits on the Owner, and the popups over it. Pomade holds the popups
// and draws the terminals and files in them (`usePopups.ts`); the cards are drawn here, where Pomade says.

import type { PopupItem } from "pomade-kit/protocol";
import type { ErrorCode, HostClient } from "pomade-kit/sdk";
import { type ReactElement, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { groupScope, isOfCrew, isWaiting } from "../../cards/ofCrew";
import { MATE_LANE } from "../../engine/sessionApi";
import { plural } from "../session/heldLines";
import { CardList, type ListedCard } from "../cards/CardList";
import { useSeenIn } from "../cards/seen";
import { Button } from "../core/Button";
import { GearIcon } from "../core/icons";
import { PRESSED_IN_A_ROW } from "../core/presses";
import { SETTINGS_TAB } from "../core/routes";
import { StatePage } from "../core/StatePage";
import { useNow } from "../core/useNow";
import { openSessionTab, sessionOpener } from "../session/openSession";
import { cancelLine } from "../session/sessionCalls";
import { SessionPopups } from "../session/SessionPopups";
import { CardPage } from "../tab/CardPage";
import type { Arrival } from "./arrival";
import { Arrived, useArrival } from "./Arrived";
import { isBusy } from "./crewState";
import { continueAll, continueCrewmate, listGroupCards, readTask, startFresh, tellMate } from "./crewCalls";
import { CutOff, cutOffWords, waitingWords } from "./CutOff";
import { useDirections } from "./directionCalls";
import { DirectionsButton, DirectionsCard } from "./DirectionsCard";
import { GroupCard } from "./GroupCard";
import { MateBox } from "./MateBox";
import styles from "./MatePage.module.css";
import { PastCard } from "./PastCard";
import { PopupTools } from "./PopupFrame";
import { PopupPlace } from "./PopupPlace";
import { ProjectIcons, useProjectIcons } from "./projectIcons";
import { isMain, itemOf, type MainItem, nextAfter, popupOf, stepBack, stepFrom } from "./popups";
import { Stage } from "./Stage";
import { TaskCard } from "./TaskCard";
import { type Crew, type Crewmate, type MateCard, crewOf, projectIn, useCrew } from "./useCrew";
import { type MapView, useMapView } from "./useMapView";
import { usePopups } from "./usePopups";
import { useTellLooked } from "./useTellLooked";
import { tabOfTask, useTaskThatLeft } from "./useTaskThatLeft";
import { WaitingButton, WaitingPlace } from "./Waiting";
import { noTerminal, roleWords } from "./words";

/** In less room a card's conversation has no column beside its text, and the list gives way. */
const CONVERSATION_FITS = 680;
const TASK_WIDTH = 560;
const GROUP_WIDTH = 820;
const DIRECTIONS_WIDTH = 560;
const PAST_WIDTH = 560;
const TOLD_MS = 2600;

const CARD_GONE = "This card does not wait for you any more.";
const NO_TAB = "Its session is not open in any tab.";

const mainOf = ({ cardId }: MateCard): MainItem => ({ kind: "card", cardId });
const taskOf = ({ project, task }: Crewmate): MainItem => ({ kind: "task", projectId: project.id, taskId: task.id });

export function MatePage({ host, groupId }: { host: HostClient; groupId: string }): ReactElement | null {
  const { loaded, reload } = useCrew(host, groupId);
  const icons = useProjectIcons(host);
  const view = useMapView();
  const arrival = useArrival(host);
  if (loaded.status === "loading") return null;
  if (loaded.status === "ready" && loaded.value !== "missing") {
    return (
      <ProjectIcons value={icons}>
        <Screen host={host} groupId={groupId} crew={loaded.value} view={view} arrival={arrival} reload={reload} />
      </ProjectIcons>
    );
  }
  return (
    <main className={styles.instead}>
      {loaded.status === "silent" ? (
        <StatePage tone="warning" title="Crew’s background part does not answer">
          Asking again…
        </StatePage>
      ) : (
        <StatePage title="This group is not here any more">It was deleted, or its projects went to another one.</StatePage>
      )}
    </main>
  );
}

function Screen({ host, groupId, crew, view, arrival, reload }: { host: HostClient; groupId: string; crew: Crew; view: MapView; arrival: Arrival | undefined; reload: () => void }): ReactElement {
  const area = useRef<HTMLDivElement>(null);
  const { state: popups, card: cardAt, now: popupsNow, ask } = usePopups(host, area);
  /** Whether "Waiting on you" is shown, and in it the cards that were answered. */
  const [list, setList] = useState(true);
  const [answeredShown, setAnsweredShown] = useState(false);
  /** The task whose Stop was pressed once. */
  const [confirming, setConfirming] = useState<string>();
  /** The card that opened in the place of an answered one. */
  const [cameByItself, setCameByItself] = useState<string>();
  /** The one of a crew whose popup was opened from its team lead's, and that lead. */
  const [cameFrom, setCameFrom] = useState<{ taskId: string; lead: MainItem }>();
  const { told, tell } = useTold();
  const directions = useDirections(host, groupId);
  const now = useNow();
  const { screen, width } = useWidth();
  const { expanded } = popups;
  const main = useMemo(() => itemOf(popups.main), [popups.main]);
  const two = popups.beside.length > 0 && expanded === null;
  const { crewmates, everywhere } = crew;
  /** The crew works in sessions of Crew's own. */
  const isOwn = crew.mate.own === true;
  useTellLooked(host, groupId, isOwn);

  // An answered card waits no more, also before the list is read again.
  const [answeredNow, setAnsweredNow] = useState<ReadonlySet<string>>(new Set());
  const waiting = useMemo(() => crew.waiting.filter((card) => !answeredNow.has(revisionOf(card))), [crew.waiting, answeredNow]);
  const answeredCards = useMemo(() => [...crew.waiting.filter((card) => answeredNow.has(revisionOf(card))), ...crew.answered], [crew, answeredNow]);

  const open = useCallback((item: MainItem, from?: MainItem) => {
    setCameByItself(undefined);
    setCameFrom(item.kind === "task" && from ? { taskId: item.taskId, lead: from } : undefined);
    setConfirming(undefined);
    void ask((to) => to.open({ main: popupOf(item) })).then((refused) => refused && tell(refused === "not-found" ? NO_TAB : "Pomade could not open it."));
  }, [ask, tell]);
  // The card it came for may be newer than the list here, or answered since.
  const arrive = useEffectEvent(async ({ cardId }: Arrival): Promise<void> => {
    if (cardId === undefined) return;
    const { cards } = await listGroupCards(host, groupId).catch(() => ({ cards: crew.waiting }));
    if (!cards.some((card) => card.cardId === cardId && isOfCrew(card) && isWaiting(card))) return tell(CARD_GONE);
    if (!waiting.some((card) => card.cardId === cardId)) reload();
    open({ kind: "card", cardId });
  });
  useEffect(() => {
    if (arrival) void arrive(arrival);
  }, [arrival]);
  /** Back to the lead's popup, while the one of its crew that was opened from it is in front. */
  const backTo = main?.kind === "task" && cameFrom?.taskId === main.taskId ? cameFrom.lead : undefined;
  const clearAll = () => {
    setConfirming(undefined);
    void ask((to) => to.close());
  };
  /** The list gives way to what opens beside a popup, and only the Owner brings it back. */
  const openBeside = async (beside: PopupItem): Promise<ErrorCode | "failed" | undefined> => {
    const refused = await ask((to) => to.open({ beside }));
    if (!refused) setList(false);
    return refused;
  };
  /** Any session's: beside the popup that is open, else by itself. */
  const openTerminal = async (tabId: string | undefined): Promise<void> => {
    if (tabId === undefined) return tell(NO_TAB);
    const terminal = { kind: "terminal", tabId } as const;
    if (popupsNow().main === null) return open(terminal);
    const refused = await openBeside(terminal);
    if (refused) tell(refused === "not-found" ? NO_TAB : "Pomade could not show its terminal.");
  };
  /** What a crewmate or the Group Leader of Crew's own sessions does, in full. */
  const openSession = sessionOpener({ host, group: crew.name, now: popupsNow, ask, openBeside, tell });
  /** A card named in a session: the card is in front, and the session goes beside it. */
  const showCardBeside = (cardId: string, key: string) => {
    const { main: now, beside } = popupsNow();
    const session = [now, ...beside].find((each) => each?.kind === "view" && each.key === key);
    setCameByItself(undefined);
    setList(false);
    void ask((to) => to.open({ main: popupOf({ kind: "card", cardId }), ...(session?.kind === "view" ? { beside: session } : {}) })).then((refused) => refused && tell("Pomade could not open it."));
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (confirming !== undefined) return setConfirming(undefined);
      const back = stepBack(popupsNow(), backTo !== undefined);
      if (back?.does === "return") {
        if (backTo) open(backTo);
      } else if (back) void ask((to) => (back.does === "shrink" ? to.arrange({ expanded: null }) : to.close(back.item && { item: back.item })));
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [confirming, popupsNow, ask, backTo, open]);

  /** In the Workspace project, as the settings are for every group. */
  const openSettings = (): void =>
    void host.tabs.openApp(SETTINGS_TAB).catch((error: unknown) => {
      console.error("Crew: the settings were not opened", error);
      tell("Pomade could not open Crew’s settings.");
    });

  const crewmateOf = (taskId: string): Crewmate | undefined => crewmates.find(({ task }) => task.id === taskId);
  /** Also of a task that has left the crew. */
  const openTerminalOf = async (taskId: string): Promise<void> => {
    const task =
      crewmateOf(taskId)?.task ??
      (await readTask(host, { task: taskId }).then(
        (read) => (read.status === "ok" ? read.task : undefined),
        () => undefined,
      ));
    await openTerminal(task && (await tabOfTask(host, task).catch(() => task.crewmate?.tabId)));
  };
  /** A crewmate's by its task, else the Group Leader's. */
  const goToSession = (taskId: string | undefined): void =>
    void (isOwn ? openSession({ groupId, lane: taskId ?? MATE_LANE }) : taskId === undefined ? openTerminal(crew.mate.tabId) : openTerminalOf(taskId));
  const openInProject = async ({ task, own }: Crewmate): Promise<string | undefined> => {
    try {
      if (own) {
        await openSessionTab(host, { groupId, lane: task.id });
        return undefined;
      }
      const tabId = await tabOfTask(host, task);
      if (tabId !== undefined) await host.agentTabs.focus(tabId);
      return undefined;
    } catch (error) {
      console.error("Crew: the crewmate's tab was not opened", error);
      return "Pomade could not open its tab: it may have been closed just now.";
    }
  };

  const seen = useSeenIn(host, useMemo(() => [...new Set([...crew.waiting, ...crew.answered].map(({ project }) => project.id))], [crew]));
  const listed = (card: MateCard): ListedCard => {
    const { project, state } = card;
    const seenOf = seen.get(project.id);
    return {
      path: card.path,
      cardId: card.cardId,
      status: "ok",
      kind: card.kind,
      title: withoutCodeMarks(card.title),
      by: fromWords(card, card.taskId === null ? undefined : crewmateOf(card.taskId)?.task),
      at: card.closedAt ?? card.revisedAt,
      unread: state === "open" && !answeredNow.has(revisionOf(card)) && seenOf !== undefined && seenOf[card.cardId] !== card.revision,
      withdrawn: state === "withdrawn",
      byCrew: card.own?.byCrew,
      news: card.own?.news,
    };
  };
  /** The next one opens in the place of a card that was answered, unless the Owner went to another popup meanwhile; what was beside the card goes. */
  const leaveAnswered = async (card: MainItem, next: MainItem | undefined): Promise<void> => {
    if (isMain(popupsNow(), card)) await ask((to) => (next ? to.open({ main: popupOf(next) }) : to.close()));
    await ask((to) => to.forget({ main: popupOf(card) }));
  };
  const at = main?.kind === "card" ? waiting.findIndex(({ cardId }) => cardId === main.cardId) : -1;
  const step = (by: 1 | -1) => {
    const next = stepFrom(waiting, at, by);
    if (next) open(mainOf(next));
  };

  const shownCard = main?.kind === "card" ? [...crew.waiting, ...crew.answered].find(({ cardId }) => cardId === main.cardId) : undefined;
  const left = useTaskThatLeft(host, shownCard?.taskId != null && !crewmateOf(shownCard.taskId) ? shownCard.taskId : undefined);

  const toolsFor = (close: "Put aside" | "Close") => (
    <PopupTools whole={expanded === "main"} onWhole={() => void ask((to) => to.arrange({ expanded: expanded === "main" ? null : "main" }))} close={close} onClose={clearAll} />
  );
  const alone = popups.beside.length === 0 && expanded === null;
  const drawMain = (item: Exclude<MainItem, { kind: "terminal" | "view" }>) => {
    switch (item.kind) {
      case "card": {
        const card = shownCard;
        const taskId = card?.taskId ?? undefined;
        const agent = taskId === undefined ? { hasTab: isOwn || crew.mate.tabId !== undefined, started: true } : (crewmateOf(taskId) ?? left);
        return (
          <CardPage
            key={item.cardId}
            host={host}
            // One that left the lists is still asked for under its group.
            project={card?.project ?? { id: groupScope(groupId), name: "" }}
            cardId={item.cardId}
            covered={expanded === "beside"}
            cameByItself={cameByItself === item.cardId}
            onOpenBeside={async (item) => {
              const refused = await openBeside(item);
              if (refused) throw new Error(refused);
            }}
            onAnswered={(comments) => {
              const next = nextAfter(waiting, at);
              if (card) setAnsweredNow((old) => new Set(old).add(revisionOf(card)));
              setCameByItself(next?.cardId);
              void leaveAnswered(item, next && mainOf(next));
              tell(comments === 0 ? "Answer sent" : `Answer sent with ${plural(comments, "comment")}`);
              reload();
            }}
            popup={{
              name: card && taskId === undefined ? "Group Leader" : (crewmateOf(taskId ?? "")?.task.key ?? left?.key ?? "Task"),
              onOpenTask: card && taskId !== undefined ? () => open({ kind: "task", projectId: card.project.id, taskId }) : undefined,
              onOpenTerminal: () => goToSession(taskId),
              onConversation: () => alone && (area.current?.clientWidth ?? Infinity) < CONVERSATION_FITS && setList(false),
              terminalOff: card && agent && noTerminal(agent),
              tools: toolsFor("Put aside"),
              fill: !alone,
            }}
          />
        );
      }
      case "task":
        return (
          <TaskCard
            key={item.taskId}
            host={host}
            project={projectIn(everywhere, item.projectId)}
            groupId={groupId}
            taskId={item.taskId}
            known={crewmateOf(item.taskId)}
            crew={crewOf(crewmates, item.taskId)}
            now={now}
            tools={toolsFor("Close")}
            width={alone ? TASK_WIDTH : undefined}
            confirming={confirming === item.taskId}
            onConfirm={(asks) => setConfirming(asks ? item.taskId : undefined)}
            onOpenCard={({ card }) => card && open(mainOf(card))}
            onBack={backTo && (() => open(backTo))}
            onOpenLead={({ id, projectId }) => open({ kind: "task", projectId, taskId: id })}
            onOpenMember={(taskId) => open({ kind: "task", projectId: item.projectId, taskId }, item)}
            onOpenTerminal={() => goToSession(item.taskId)}
            onOpenInProject={openInProject}
            onOpenPage={(page) => void openBeside(page).then((refused) => refused && tell("Pomade could not open the page."))}
            onChanged={reload}
          />
        );
      case "group":
        return <GroupCard host={host} groupId={groupId} crew={crew} now={now} tools={toolsFor("Close")} width={alone ? GROUP_WIDTH : undefined} onChanged={reload} />;
      case "conversations":
        return (
          <PastCard
            host={host}
            groupId={groupId}
            group={crew.name}
            now={now}
            tools={toolsFor("Close")}
            width={alone ? PAST_WIDTH : undefined}
            onOpenSession={(past) => void openSession({ groupId, lane: MATE_LANE, past })}
            onOpen={(path) => void openBeside({ kind: "file", path }).then((refused) => refused && tell(refused === "not-found" ? "Its file is not there any more." : "Pomade could not open it."))}
          />
        );
      case "directions":
        return <DirectionsCard host={host} groupId={groupId} group={crew.name} loaded={directions.loaded} tools={toolsFor("Close")} width={alone ? DIRECTIONS_WIDTH : undefined} tell={tell} onChanged={directions.reload} />;
    }
  };
  const working = crewmates.filter(({ state }) => isBusy(state)).length;
  const cutOff = (isOwn ? waitingWords : cutOffWords)(crewmates.filter(({ state }) => state === "cut-off").length, crew.mate.cutOff === true);
  const { doing, tabId: mateTab } = crew.mate;
  return (
    <div ref={screen} className={styles.screen} data-arrives={arrival && ""}>
      {arrival && <Arrived group={crew.name} />}
      <header className={styles.top}>
        <h1>{crew.name}</h1>
        <span className={styles.sum}>{crewmates.length === 0 ? "no crewmates" : `${working} working · ${crewmates.length} in the crew`}</span>
        <span className={styles.gap} />
        <Button size="small" onPress={() => open({ kind: "group" })}>
          Group
        </Button>
        <DirectionsButton loaded={directions.loaded} onPress={() => open({ kind: "directions" })} />
        <Button size="small" square name="Crew settings" hint="Crew settings" onPress={openSettings}>
          <GearIcon />
        </Button>
        <WaitingButton count={waiting.length} shown={list} onPress={() => setList(!list)} />
      </header>
      <div className={styles.row}>
        <main className={styles.center}>
          <div className={styles.middle}>
            <Stage
              crewmates={crewmates}
              view={view}
              doing={doing}
              screen={width}
              covered={main !== undefined}
              onOpenMate={isOwn ? () => goToSession(undefined) : mateTab === undefined ? undefined : () => void openTerminal(mateTab)}
              onOpen={(crewmate) => open(taskOf(crewmate))}
              onOpenPast={() => open({ kind: "conversations" })}
              onTell={tell}
              onStartFresh={() =>
                void startFresh(host, groupId).then((said) => {
                  // In the terminals' way the line under the Group Leader tells how it goes on.
                  const words = said ?? (isOwn ? "Your next message begins a new conversation." : undefined);
                  if (words !== undefined) tell(words);
                  reload();
                })
              }
            />
            <div ref={area} className={styles.area} />
            {main && (
              <PopupPlace
                mainKey={main.kind === "terminal" || main.kind === "view" ? undefined : JSON.stringify(main)}
                main={main.kind === "terminal" || main.kind === "view" ? null : drawMain(main)}
                at={alone ? null : cardAt}
                covered={expanded === "beside"}
                two={two}
                nav={
                  <>
                    {at >= 0 && waiting.length > 1 && (
                      <>
                        <button type="button" className={styles.step} aria-label="Previous card" {...PRESSED_IN_A_ROW} title="Previous card" onClick={() => step(-1)}>
                          ‹
                        </button>
                        {at + 1} / {waiting.length}
                        <button type="button" className={styles.step} aria-label="Next card" {...PRESSED_IN_A_ROW} title="Next card" onClick={() => step(1)}>
                          ›
                        </button>
                      </>
                    )}
                    <Button size="small" look="ghost" onPress={clearAll}>
                      Clear
                    </Button>
                  </>
                }
                onSwap={() => void ask((to) => to.arrange({ swapped: !popupsNow().swapped }))}
                onClear={clearAll}
              />
            )}
            <SessionPopups host={host} views={popups.views} onShowCard={showCardBeside} />
          </div>
          {cutOff && !main && (
            <CutOff
              words={cutOff}
              crewmates={isOwn ? crewmates : undefined}
              onContinueOne={async (crewmate) => {
                const said = await continueCrewmate(host, crewmate);
                reload();
                return said;
              }}
              onContinue={async () => {
                const said = await continueAll(host, groupId);
                reload();
                return said;
              }}
            />
          )}
          <div className={styles.foot}>
            <MateBox
              mate={crew.mate}
              onSend={async (text) => {
                const said = await tellMate(host, groupId, text);
                reload();
                return said;
              }}
              onCancel={async (id) => {
                const said = await cancelLine(host, { groupId, lane: MATE_LANE }, id);
                reload();
                return said;
              }}
            />
            {told !== undefined && (
              <div className={styles.told} role="status">
                {told}
              </div>
            )}
          </div>
        </main>
        <WaitingPlace shown={list}>
          <CardList
            roomy
            open={waiting.map(listed)}
            answered={answeredCards.map(listed)}
            answeredShown={answeredShown}
            onAnsweredShown={setAnsweredShown}
            openCardId={main?.kind === "card" ? main.cardId : undefined}
            message={waiting.length === 0 ? "Nothing waits on you." : undefined}
            now={now}
            onOpen={(cardId) => {
              const card = [...waiting, ...answeredCards].find((each) => each.cardId === cardId);
              if (card) open(mainOf(card));
            }}
          />
        </WaitingPlace>
      </div>
    </div>
  );
}

/** Whose card it is, then the answer it got; one whose answer waits says that in its place. */
function fromWords({ taskId, project, answerLabel, own }: MateCard, task: Crewmate["task"] | undefined): string {
  const role = task?.role === "lead" ? ["Team lead"] : task?.specialist === undefined ? [] : [roleWords(task.specialist)];
  const from = own?.byCrew ? ["Crew", ...(own.everyGroup ? ["All groups"] : taskId === null ? [] : [project.name])] : taskId === null ? ["Group Leader"] : [...role, project.name];
  return [...from, ...(answerLabel === null || own?.news ? [] : [answerLabel])].join(" · ");
}

const revisionOf = ({ project, cardId, revision }: MateCard): string => `${project.id}/${cardId}@${revision}`;

/** A sentence over the screen that goes by itself. */
function useTold(): { told: string | undefined; tell: (words: string) => void } {
  const [told, setTold] = useState<{ words: string }>();
  useEffect(() => {
    if (!told) return;
    const timer = setTimeout(() => setTold(undefined), TOLD_MS);
    return () => clearTimeout(timer);
  }, [told]);
  return { told: told?.words, tell: useCallback((words: string) => setTold({ words }), []) };
}

function useWidth() {
  const screen = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(window.innerWidth);
  useLayoutEffect(() => {
    const box = screen.current;
    if (!box) return;
    // A frame that is not shown may have no width.
    const measure = () => box.clientWidth > 0 && setWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return { screen, width };
}
