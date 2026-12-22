// The screen of a group's first mate: the crew, what waits on the Owner, and the popups over it. It is a page of Crew's
// in the app's screen of the group (`MateScreen.tsx`) and behind the tab's route `mate/<group id>`, and knows nothing of
// what is around it.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { CardList, type ListedCard } from "../cards/CardList";
import { useSeenIn } from "../cards/seen";
import { Button } from "../core/Button";
import { StatePage } from "../core/StatePage";
import { useNow } from "../core/useNow";
import { CardPage } from "../tab/CardPage";
import { fillBeside } from "./beside";
import { continueAll } from "./crewCalls";
import { useDirections } from "./directionCalls";
import { DirectionsButton, DirectionsCard } from "./DirectionsCard";
import { GroupCard } from "./GroupCard";
import { tellMate } from "./laterCalls";
import { CutOff, MateBox } from "./MateBox";
import styles from "./MatePage.module.css";
import { PopupFrame, PopupTools } from "./PopupFrame";
import { PopupPair } from "./PopupPair";
import { answered, type BesideItem, clear, closeBeside, escape, keyOf, type MainItem, nextAfter, NO_POPUPS, openBeside, openMain, type Popups, share, stepFrom, swap, toggleWhole, unroll } from "./popups";
import { Stage } from "./Stage";
import { TaskCard } from "./TaskCard";
import { type Crew, type Crewmate, type CrewProject, type MateCard, useCrew } from "./useCrew";
import { WaitingButton, WaitingPlace } from "./Waiting";

const TASK_WIDTH = 560;
const GROUP_WIDTH = 820;
const DIRECTIONS_WIDTH = 560;
const TOLD_MS = 2600;

/** Each group's popups as they were left, while Crew's tab shows something else; a screen's frame stays as it is. */
const left = new Map<string, Popups>();

const mainOf = (card: MateCard): MainItem => ({ kind: "card", projectId: card.project.id, cardId: card.cardId });
const taskOf = ({ project, task }: Crewmate): MainItem => ({ kind: "task", projectId: project.id, taskId: task.id });

export function MatePage({ host, groupId }: { host: HostClient; groupId: string }): ReactElement | null {
  const { loaded, reload } = useCrew(host, groupId);
  if (loaded.status === "loading") return null;
  if (loaded.status === "ready" && loaded.value !== "missing") return <Screen host={host} groupId={groupId} crew={loaded.value} reload={reload} />;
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

function Screen({ host, groupId, crew, reload }: { host: HostClient; groupId: string; crew: Crew; reload: () => void }): ReactElement {
  const [popups, setPopups] = useState(() => left.get(groupId) ?? NO_POPUPS);
  useEffect(() => void left.set(groupId, popups), [groupId, popups]);
  /** The task whose Stop was pressed once. */
  const [confirming, setConfirming] = useState<string>();
  const { told, tell } = useTold();
  const directions = useDirections(host, groupId);
  const now = useNow();
  const { screen, width } = useWidth();
  const { main, beside, whole } = popups;
  const { crewmates, everywhere } = crew;

  // An answered card waits no more, also before the list is read again.
  const [answeredNow, setAnsweredNow] = useState<ReadonlySet<string>>(new Set());
  const waiting = useMemo(() => crew.waiting.filter((card) => !answeredNow.has(revisionOf(card))), [crew.waiting, answeredNow]);
  const answeredCards = useMemo(() => [...crew.waiting.filter((card) => answeredNow.has(revisionOf(card))), ...crew.answered], [crew, answeredNow]);

  const open = (item: MainItem) => {
    setConfirming(undefined);
    setPopups((old) => openMain(old, item));
  };
  const clearAll = () => {
    setConfirming(undefined);
    setPopups(clear);
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (confirming !== undefined) setConfirming(undefined);
      else setPopups(escape);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [confirming]);

  const projectOf = (id: string): CrewProject => everywhere.find((project) => project.id === id) ?? { id, name: "" };
  const crewmateOf = (taskId: string): Crewmate | undefined => crewmates.find(({ task }) => task.id === taskId);
  const openInProject = async ({ task }: Crewmate): Promise<string | undefined> => {
    try {
      if (task.crewmate) await host.agentTabs.focus(task.crewmate.tabId);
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
      title: card.title,
      by: card.answerLabel === null ? project.name : `${project.name} · ${card.answerLabel}`,
      at: card.closedAt ?? card.revisedAt,
      unread: state === "open" && !answeredNow.has(revisionOf(card)) && seenOf !== undefined && seenOf[card.cardId] !== card.revision,
      withdrawn: state === "withdrawn",
    };
  };
  const at = main?.kind === "card" ? waiting.findIndex(({ cardId, project }) => cardId === main.cardId && project.id === main.projectId) : -1;
  const step = (by: 1 | -1) => {
    const next = stepFrom(waiting, at, by);
    if (next) open(mainOf(next));
  };

  const toolsFor = (which: "main" | "beside", close: "Put aside" | "Close", onClose: () => void) => (
    <PopupTools whole={whole === which} onWhole={() => setPopups((old) => toggleWhole(old, which))} close={close} onClose={onClose} />
  );
  const drawMain = (item: MainItem) => {
    const isWhole = whole === "main";
    const alone = beside === undefined && !isWhole;
    switch (item.kind) {
      case "card": {
        const card = [...crew.waiting, ...crew.answered].find(({ cardId, project }) => cardId === item.cardId && project.id === item.projectId);
        const taskId = card?.taskId ?? undefined;
        const crewmate = taskId === undefined ? undefined : crewmateOf(taskId);
        return (
          <CardPage
            key={keyOf(item)}
            host={host}
            project={projectOf(item.projectId)}
            cardId={item.cardId}
            covered={whole === "beside"}
            onOpenBeside={(file) => setPopups((old) => openBeside(old, { kind: "file", ...file }))}
            onAnswered={() => {
              const next = nextAfter(waiting, at);
              if (card) setAnsweredNow((old) => new Set(old).add(revisionOf(card)));
              setPopups((old) => answered(old, item, next && mainOf(next)));
              tell("Answer sent");
              reload();
            }}
            popup={{
              name: crewmate?.task.key ?? "Task",
              onOpenTask: taskId === undefined ? undefined : () => open({ kind: "task", projectId: item.projectId, taskId }),
              onOpenTerminal: () => taskId !== undefined && setPopups((old) => openBeside(old, { kind: "terminal", projectId: item.projectId, taskId })),
              tools: toolsFor("main", "Put aside", clearAll),
              fill: !alone,
            }}
          />
        );
      }
      case "task":
        return (
          <TaskCard
            key={keyOf(item)}
            host={host}
            project={projectOf(item.projectId)}
            taskId={item.taskId}
            known={crewmateOf(item.taskId)}
            now={now}
            tools={toolsFor("main", "Close", clearAll)}
            width={alone ? TASK_WIDTH : undefined}
            whole={false}
            confirming={confirming === item.taskId}
            onConfirm={(asks) => setConfirming(asks ? item.taskId : undefined)}
            onOpenCard={({ card }) => card && open(mainOf(card))}
            onOpenTerminal={() => setPopups((old) => openBeside(old, { kind: "terminal", projectId: item.projectId, taskId: item.taskId }))}
            onOpenInProject={openInProject}
            onChanged={reload}
          />
        );
      case "group":
        return <GroupCard host={host} groupId={groupId} crew={crew} tools={toolsFor("main", "Close", clearAll)} width={alone ? GROUP_WIDTH : undefined} whole={false} onChanged={reload} />;
      case "directions":
        return <DirectionsCard host={host} groupId={groupId} group={crew.name} loaded={directions.loaded} tools={toolsFor("main", "Close", clearAll)} width={alone ? DIRECTIONS_WIDTH : undefined} tell={tell} onChanged={directions.reload} />;
    }
  };
  const lineOf = (item: BesideItem) => (item.kind === "file" ? { tag: "File", name: item.path.slice(item.path.lastIndexOf("/") + 1) } : { tag: "Terminal", name: crewmateOf(item.taskId)?.task.title ?? projectOf(item.projectId).name });
  const drawBeside = (item: BesideItem, index: number) => {
    const { tag, name } = lineOf(item);
    const crewmate = item.kind === "terminal" ? crewmateOf(item.taskId) : undefined;
    const goTo =
      item.kind === "file"
        ? () => host.tabs.openFile({ path: item.path, projectId: item.projectId }).then(() => undefined, () => "Pomade could not open the file.")
        : crewmate?.isOpen
          ? () => openInProject(crewmate)
          : undefined;
    return (
      <PopupFrame
        tag={tag}
        name={name}
        hint={item.kind === "file" ? item.path : name}
        whole={whole === "beside"}
        actions={
          <Button size="small" hint={goTo ? undefined : "Its session is not open in any tab"} onPress={goTo && (() => void goTo().then((said) => said !== undefined && tell(said)))}>
            Open in project
          </Button>
        }
        tools={toolsFor("beside", "Close", () => setPopups((old) => closeBeside(old, index)))}
      >
        {fillBeside(item)}
      </PopupFrame>
    );
  };

  const working = crewmates.filter(({ state }) => state === "working" || state === "pausing").length;
  const cutOff = crewmates.filter(({ state }) => state === "cut-off").length;
  const doing = crew.mate === "absent" ? "not there yet" : crew.mate.doing;
  return (
    <div ref={screen} className={styles.screen}>
      <header className={styles.top}>
        <h1>{crew.name}</h1>
        <span className={styles.sum}>{crewmates.length === 0 ? "no crewmates" : `${working} working · ${crewmates.length} in the crew`}</span>
        <span className={styles.gap} />
        <Button size="small" onPress={() => open({ kind: "group" })}>
          Group
        </Button>
        <DirectionsButton loaded={directions.loaded} onPress={() => open({ kind: "directions" })} />
        <WaitingButton count={waiting.length} shown={popups.list} onPress={() => setPopups((old) => ({ ...old, list: !old.list }))} />
      </header>
      <div className={styles.row}>
        <main className={styles.center}>
          <div className={styles.middle}>
            <Stage crewmates={crewmates} doing={doing} screen={width} covered={main !== undefined} onOpen={(crewmate) => open(taskOf(crewmate))} />
            {main && (
              <PopupPair
                mainKey={keyOf(main)}
                main={drawMain(main)}
                mainWhole={whole === "main"}
                beside={beside}
                drawOpen={drawBeside}
                lineOf={lineOf}
                share={popups.share}
                swapped={popups.swapped}
                nav={
                  <>
                    {at >= 0 && waiting.length > 1 && (
                      <>
                        <button type="button" className={styles.step} aria-label="Previous card" title="Previous card" onClick={() => step(-1)}>
                          ‹
                        </button>
                        {at + 1} / {waiting.length}
                        <button type="button" className={styles.step} aria-label="Next card" title="Next card" onClick={() => step(1)}>
                          ›
                        </button>
                      </>
                    )}
                    <Button size="small" look="ghost" onPress={clearAll}>
                      Clear
                    </Button>
                  </>
                }
                onShare={(part) => setPopups((old) => share(old, part))}
                onSwap={() => setPopups(swap)}
                onUnroll={(index) => setPopups((old) => unroll(old, index))}
                onCloseBeside={(index) => setPopups((old) => closeBeside(old, index))}
                onClear={clearAll}
              />
            )}
          </div>
          {cutOff > 0 && !main && (
            <CutOff
              count={cutOff}
              onContinue={async () => {
                const said = await continueAll(host, groupId);
                reload();
                return said;
              }}
            />
          )}
          <MateBox
            mate={crew.mate}
            onSend={async (text) => {
              const said = await tellMate(host, groupId, text);
              reload();
              return said;
            }}
          />
        </main>
        <WaitingPlace shown={popups.list}>
          <CardList
            roomy
            open={waiting.map(listed)}
            answered={answeredCards.map(listed)}
            answeredShown={popups.answered}
            onAnsweredShown={(shown) => setPopups((old) => ({ ...old, answered: shown }))}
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
      {told !== undefined && (
        <div className={styles.told} role="status">
          {told}
        </div>
      )}
    </div>
  );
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
    // A tab behind another has no width.
    const measure = () => box.clientWidth > 0 && setWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return { screen, width };
}
