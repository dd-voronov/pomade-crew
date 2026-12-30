// The screen of the workspace's First Mate, one for all groups, as Pomade's full-screen place holds it. Empty, it has the
// avatar, the message field, a line in each right corner and two small buttons. The avatar is big while nothing is open or
// said, smaller beside a panel, the circle or a receipt, and mini on top of the field while something takes the middle.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type WheelEvent } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { FirstMateAnswer, SwitchTo } from "../../firstMate/api";
import { Button } from "../core/Button";
import { GearIcon } from "../core/icons";
import { StatePage } from "../core/StatePage";
import { useSaved } from "../core/useSaved";
import { arrivalRoute } from "../mate/arrival";
import page from "../mate/MatePage.module.css";
import { choose, handOverBy, letGo } from "../session/chosenFiles";
import { part, type Picture, pictureAt } from "../session/parts";
import { useDrop } from "../session/SessionFoot";
import { Avatar, type Gaze } from "./Avatar";
import { addFiles, callBack, closeUpdate, pickGroup, readFile, readRequest, sendPart, setSettings, switchTo } from "./calls";
import { Circle } from "./Circle";
import { Field } from "./Field";
import { Files } from "./Files";
import { type DraftEdit, Earlier } from "./Middle";
import { Opened } from "./Opened";
import { DocumentsIcon, FilesIcon, type Opens, OpensContext, SentPictures, Tool } from "./parts";
import parts from "./parts.module.css";
import { Documents, type Edits, SettingsPopup } from "./Popups";
import { Asks, Looking, Receipt, Replied } from "./Receipts";
import styles from "./Screen.module.css";
import side from "./Side.module.css";
import { CircleButton, GroupsLine, GroupsPanel, ListsLine, ListsPanel, type Tab } from "./Side";
import { keyOf, type Kind, KINDS, needWords, numberOf, projectOf, questionsIn, receiptsIn, waitingCards } from "./standing";
import { isStill, Trip, TRIP_MS } from "./Trip";
import { UpdateCard, UpdateList } from "./Update";
import { useFirstMate, useNews } from "./useFirstMate";
import { useSends } from "./useSends";
import { type StopsWorkRun, useStopsWork } from "./useStopsWork";

/** The key of Crew's state with the panels that were open; `lists` has the tab in it. */
const PANELS_KEY = "firstMatePanels";
type Panels = { groups: boolean; lists: boolean; tall: "groups" | "lists" | null; tab: Tab };
const FOLDED: Panels = { groups: false, lists: false, tall: null, tab: "requests" };

export function FirstMateScreen({ host }: { host: HostClient }): ReactElement {
  const { loaded, reload } = useFirstMate(host);
  const [panels, setPanels] = useSaved<Panels>(host, PANELS_KEY);
  if (loaded.status === "ready" && loaded.value === "none")
    return (
      <main className={page.instead}>
        <StatePage title="The First Mate needs a crew in its own sessions">Your crew works in Pomade’s terminals. Crew’s settings change that.</StatePage>
      </main>
    );
  if (loaded.status !== "ready" || loaded.value === "none" || panels === undefined)
    return (
      <main className={page.instead}>
        {loaded.status === "silent" && (
          <StatePage tone="warning" title="Crew’s background part does not answer">
            The First Mate comes back once it does.
          </StatePage>
        )}
      </main>
    );
  return <Screen host={host} data={loaded.value} reload={reload} panels={{ ...FOLDED, ...panels }} onPanels={setPanels} />;
}

type Popup = "documents" | "files" | "settings" | "update";
type Middle = { is: Kind; id: string } | { is: "circle" } | { is: "earlier" };
/** `needs`: the keys of the cards that came. */
type Notice = { is: "away"; words: string } | { is: "needs"; cards: string[] };

/** Under this width a panel lies over the middle, one at a time. */
const BESIDE_FROM = 700;
const MINI = 40;
const [NEEDS_MS, AWAY_MS] = [7000, 14_000];
const [GLANCE_UP_MS, GLANCE_DOWN_MS] = [3200, 1600];
/** A push of the wheel, not its last breath. */
const PUSH = 12;

type Room = { width: number; W: number; H: number; top: number; h: number; left: number; field: number };
const NO_ROOM: Room = { width: 0, W: 0, H: 0, top: 0, h: 0, left: 0, field: 0 };

/** Where the parts of the screen stand, for the avatar, which is over them all. */
function useRoom() {
  const screen = useRef<HTMLElement>(null);
  const center = useRef<HTMLDivElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(NO_ROOM);
  useLayoutEffect(() => {
    const measure = () => {
      const form = foot.current?.querySelector("form");
      if (!screen.current || !center.current || !middle.current || !form || screen.current.clientWidth === 0) return;
      const [c, m, f] = [center.current, middle.current, form].map((each) => each.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
      const next: Room = { width: screen.current.clientWidth, W: c.width, H: c.height, top: m.top - c.top, h: m.height, left: f.left - c.left, field: f.top - c.top };
      setRoom((old) => ((Object.keys(next) as (keyof Room)[]).every((key) => Math.abs(old[key] - next[key]) < 0.5) ? old : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const each of [screen.current, center.current, middle.current, foot.current]) if (each) watch.observe(each);
    return () => watch.disconnect();
  }, []);
  return { screen, center, middle, foot, room };
}

type ScreenProps = { host: HostClient; data: FirstMateAnswer; reload: () => void; panels: Panels; onPanels: (panels: Panels) => void };

function Screen({ host, data, reload, panels, onPanels }: ScreenProps): ReactElement {
  const { groups, requests, conversations, sorting, on, update } = data;
  const { screen, center, middle: mid, foot, room } = useRoom();
  const field = useRef<HTMLTextAreaElement>(null);
  const [middle, setMiddle] = useState<Middle>();
  const [chosen, setPopup] = useState<Popup>();
  // Another window may have closed the card about the update while its list is open here.
  const popup = chosen === "update" && !update ? undefined : chosen;
  const [edits, setEdits] = useState<Edits>({});
  const [drafts, setDrafts] = useState<Readonly<Record<string, DraftEdit>>>({});
  const [notice, setNotice] = useState<Notice>();
  const [news, setNews] = useState(0);
  const [trouble, setTrouble] = useState<string>();
  const [hasHello, setHasHello] = useState(true);
  /** Ids of messages and requests the Owner just had to do with: where they get to is shown. */
  const [followed, setFollowed] = useState<ReadonlySet<string>>(new Set());
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [trip, setTrip] = useState<DOMRect>();
  const leaving = trip !== undefined;
  const follow = useCallback((id: string) => setFollowed((all) => new Set(all).add(id)), []);
  const putAway = useCallback((id: string) => setGone((all) => new Set(all).add(id)), []);

  const { text, setText, files, add, takeAway, send, giveBack, onTheWay } = useSends(host, data, {
    onDone: (message) => {
      follow(message);
      reload();
    },
    onRefused: setTrouble,
  });
  const isBlank = text.trim() === "" && files.length === 0;
  const take = (list: File[]) => {
    setTrouble(undefined);
    void add(list).then((refusal) => {
      setTrouble(refusal);
      back();
    });
  };
  const drop = useDrop(on && !leaving ? take : undefined);

  /* Panels: the keyboard goes along with what folds and unfolds. */
  const beside = room.width === 0 || room.width >= BESIDE_FROM;
  const open = beside ? panels : { ...panels, lists: panels.lists && !panels.groups, tall: null };
  const isSideOpen = open.groups || open.lists;
  const focusNext = useRef<string>(undefined);
  useEffect(() => {
    if (focusNext.current === undefined) return;
    document.getElementById(focusNext.current)?.focus({ preventScroll: true });
    focusNext.current = undefined;
  });
  const turn = (which: "groups" | "lists", unfold: boolean) => {
    const other = which === "groups" ? "lists" : "groups";
    focusNext.current = `${which}-${unfold ? "fold" : "line"}`;
    onPanels({ ...panels, [which]: unfold, ...(unfold && !beside ? { [other]: false } : {}), tall: panels.tall === (unfold ? other : which) ? null : panels.tall });
  };
  const stretch = (which: "groups" | "lists") => onPanels(panels.tall === which ? { ...panels, tall: null } : { ...panels, groups: which === "groups", lists: which === "lists", tall: which });
  /** In a narrow place a panel lies over the middle, so what opens there folds it. */
  const clearOver = () => {
    if (!beside && isSideOpen) onPanels({ ...panels, groups: false, lists: false });
  };
  const back = () => field.current?.focus({ preventScroll: true });
  const show = (next: Middle) => {
    setPopup(undefined);
    clearOver();
    setMiddle(next);
  };
  const close = () => {
    setMiddle(undefined);
    back();
  };
  const closePopup = () => {
    setPopup(undefined);
    back();
  };
  const pop = (which: Popup) => {
    clearOver();
    setPopup(popup === which ? undefined : which);
  };
  const openOne = (kind: Kind, id: string) => {
    show({ is: kind, id });
    if (kind === "conversation") back();
  };
  const opens: Opens = (kind, { number }) => {
    const found = (kind === "request" ? requests : conversations).find((each) => each.number === number);
    return found && (() => openOne(kind, found.id));
  };

  /* What is said above the field. */
  const isTalking = middle?.is === "conversation" && popup === undefined;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), notice.is === "away" ? AWAY_MS : NEEDS_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  useNews(host, data, reload, {
    onCards: (cards) => {
      setNews((count) => count + 1);
      // While the Owner writes or talks, only the corner changes.
      if (isBlank && !isTalking && !leaving) setNotice((old) => ({ is: "needs", cards: [...(old?.is === "needs" ? old.cards : []), ...cards] }));
    },
    onBack: (words) => {
      if (isBlank) setMiddle(undefined);
      if (words !== undefined) {
        setNews((count) => count + 1);
        setNotice({ is: "away", words });
      }
    },
  });

  /* Going to a group. */
  const go = (groupId: string, from: DOMRect, cardId?: string) => {
    if (leaving) return;
    const route = arrivalRoute(String(Date.now()), cardId);
    setTrip(from);
    setTrouble(undefined);
    setTimeout(
      () => {
        host.screen.open({ screen: "first-mate", key: groupId, route }).then(
          () => {
            // The circle and what stood in the middle don't stay; panels, questions and unsent words do.
            setMiddle(undefined);
            setPopup(undefined);
            setNotice(undefined);
            setGone((all) => new Set([...all, ...receipts.map(({ id }) => id)]));
            setTrip(undefined);
          },
          (error: unknown) => {
            console.error("Crew: a group's screen did not open", error);
            setTrip(undefined);
            setTrouble("This group could not be opened right now.");
          },
        );
      },
      isStill() ? 0 : TRIP_MS,
    );
  };

  /* What the Owner does with a message. */
  const above = useStopsWork(setTrouble);
  const inMiddle = useStopsWork(setTrouble);
  const settle = () => {
    setTrouble(undefined);
    reload();
  };
  const gotIt = () =>
    void closeUpdate(host).then((answer) => {
      if (answer.status === "refused") return setTrouble(answer.reason);
      setPopup((now) => (now === "update" ? undefined : now));
      settle();
      back();
    });
  /** Its own words, whole; the lines have only the first of them. */
  const wordsWhole = async (id: string): Promise<string | undefined> => {
    const message = sorting.find((each) => each.id === id);
    if (message) return message.text;
    const read = await readRequest(host, id).catch(() => undefined);
    return read?.status === "ok" ? read.request.words : undefined;
  };
  const takeBack = (run: StopsWorkRun, id: string) => {
    const words = wordsWhole(id);
    const message = requests.find((each) => each.id === id)?.message ?? id;
    run(
      id,
      (stopWork) => callBack(host, id, stopWork),
      () => {
        putAway(id);
        void words.then((whole) => {
          if (whole !== undefined) giveBack(whole, message);
        });
        settle();
        back();
      },
    );
  };
  const turnInto = (run: StopsWorkRun, id: string, to: SwitchTo) =>
    run(
      id,
      (stopWork) => switchTo(host, id, to, stopWork),
      (answer) => {
        if (answer.status === "done") {
          if (to === "conversation") openOne("conversation", answer.id);
          else {
            setMiddle(undefined);
            follow(answer.id);
          }
        } else follow(id);
        settle();
        back();
      },
    );
  const passTo = (run: StopsWorkRun, id: string, groupId: string) =>
    run(
      id,
      (stopWork) => pickGroup(host, id, groupId, stopWork),
      (answer) => {
        if (answer.status === "missing") return setTrouble("This group is gone. Choose another one.");
        follow(id);
        settle();
        back();
      },
    );
  /** In place of files that are gone. */
  const addAgain = (id: string, list: readonly File[]) =>
    above.run(
      id,
      async () => {
        const { taken, refusal } = await choose([], list);
        try {
          return refusal === undefined ? await addFiles(host, id, await handOverBy((each) => sendPart(host, each), taken)) : { status: "refused" as const, reason: refusal };
        } catch (error) {
          console.error("Crew: a file for a request was not handed over", error);
          return { status: "refused" as const, reason: "The file could not be handed over. Try again." };
        } finally {
          taken.forEach(letGo);
        }
      },
      () => {
        follow(id);
        settle();
        back();
      },
    );

  // What is sorted while the screen is there is followed, and so is what a conversation begins with.
  const sorted = sorting.map(({ id }) => id).join(" ");
  useEffect(() => {
    if (sorted !== "") setFollowed((all) => (sorted.split(" ").every((id) => all.has(id)) ? all : new Set([...all, ...sorted.split(" ")])));
  }, [sorted]);
  const opened = useRef(new Set<string>());
  const begun = conversations.find((each) => each.message !== undefined && followed.has(each.message) && !opened.current.has(each.id))?.id ?? requests.find(({ id, became }) => became !== undefined && followed.has(id) && !opened.current.has(became.id))?.became?.id;
  useEffect(() => {
    if (begun === undefined) return;
    opened.current.add(begun);
    setMiddle({ is: "conversation", id: begun });
  }, [begun]);

  const write = () => {
    if (isBlank || !on) return;
    setNotice(undefined);
    setTrouble(undefined);
    setHasHello(false);
    setGone((all) => new Set([...all, ...receipts.map(({ id }) => id), ...(replied ? [replied.id] : [])]));
    if (isTalking) return send(text, middle.id);
    if (middle?.is === "circle" || middle?.is === "earlier") setMiddle(undefined);
    send(text, undefined);
  };

  /* Which of all that is in front. */
  const latest: { text: string; files?: readonly { name: string }[] } | undefined = onTheWay.filter(({ conversation }) => conversation === undefined).at(-1) ?? sorting.find(({ stage }) => stage === "sorting");
  const questions = questionsIn(data);
  const viewed = middle?.is === "request" ? questions.find(({ id }) => id === middle.id) : undefined;
  const question = viewed ?? questions[0];
  const receipts = receiptsIn(requests, followed, gone);
  const replied = sorting.find(({ id, stage }) => stage === "replied" && followed.has(id) && !gone.has(id));
  const isShort = latest !== undefined || question !== undefined || receipts.length > 0 || replied !== undefined || update !== undefined;
  const all = waitingCards(groups);
  const circle = middle?.is === "circle" && all.length > 0 && popup === undefined;
  const takesMiddle = popup !== undefined || (middle !== undefined && middle.is !== "circle");
  const form = takesMiddle ? "mini" : circle || isSideOpen || isShort ? "smaller" : "big";
  const canLookBack = requests.length + conversations.length > 0;
  const isNew = !canLookBack && sorting.length === 0;
  const toggleCircle = () => (circle ? close() : show({ is: "circle" }));

  /* The avatar. */
  const big = Math.max(72, Math.min(room.h * 0.5, room.W * 0.42, 208));
  const smaller = Math.max(60, Math.min(big * 0.6, room.h - 12, 116));
  // In a low place the circle needs the room more than the avatar does.
  const amid = room.h < 420 ? Math.min(smaller, 64) : smaller;
  const size = circle ? amid : { mini: MINI, big, smaller }[form];
  const at = form === "mini" ? { x: room.left + MINI / 2 + 6, y: room.field - MINI / 2 - 1 } : { x: room.W / 2, y: room.top + room.h / 2 };
  const [glance, setGlance] = useState<Gaze>();
  const down = receipts.at(-1)?.id;
  useEffect(() => {
    if (!notice && down === undefined) return;
    setGlance(notice ? { x: 1, y: -1 } : { x: 1, y: 0.9 });
    const timer = setTimeout(() => setGlance(undefined), notice ? GLANCE_UP_MS : GLANCE_DOWN_MS);
    return () => {
      clearTimeout(timer);
      setGlance(undefined);
    };
  }, [notice, down]);

  /* Esc closes what is in front. */
  const escape = (): boolean => {
    if (leaving) return false;
    if (!beside && isSideOpen) turn(open.groups ? "groups" : "lists", false);
    else if (popup) closePopup();
    else if (middle) close();
    else if (receipts.some(({ state }) => state !== "on-its-way")) receipts.filter(({ state }) => state !== "on-its-way").forEach(({ id }) => putAway(id));
    else if (replied) putAway(replied.id);
    else if (trouble !== undefined) setTrouble(undefined);
    else if (notice) setNotice(undefined);
    else if (isNew && hasHello) setHasHello(false);
    else return false;
    return true;
  };
  const latestEscape = useRef(escape);
  useEffect(() => {
    latestEscape.current = escape;
  });
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("[role=menu]") && latestEscape.current()) event.preventDefault();
    };
    addEventListener("keydown", press);
    field.current?.focus({ preventScroll: true });
    return () => removeEventListener("keydown", press);
  }, []);
  const wheel = ({ deltaY, target }: WheelEvent) => {
    if (deltaY < -PUSH && !middle && !popup && canLookBack && target instanceof Element && !target.closest("section, aside, form, [role=status], [role=group]")) setMiddle({ is: "earlier" });
  };

  const pictures = useMemo(
    () =>
      part<Picture | null>(async (id) => {
        const found = await readFile(host, id);
        return found.status === "ok" && found.picture ? pictureAt(`data:${found.picture.type};base64,${found.picture.data}`) : null;
      }, null),
    [host],
  );

  const talk = isTalking ? conversations.find(({ id }) => id === middle.id) : undefined;
  const hinders = data.problem ?? (question?.is === "waits" ? undefined : data.hindrance);
  const came = notice?.is === "needs" ? all.filter((each) => notice.cards.includes(keyOf(each))) : [];
  const [first] = came;
  const told = trouble !== undefined && (
    <p className={styles.line} data-bad="" role="alert">
      {trouble}
    </p>
  );
  const line = !on ? (
    <p className={styles.line}>
      The First Mate is off. The groups go on without it.{" "}
      <Button
        size="small"
        onPress={() =>
          void setSettings(host, { on: true }).then((answer) => {
            if (answer.status === "refused") setTrouble(answer.reason);
            else settle();
          })
        }
      >
        Turn on
      </Button>
    </p>
  ) : told ? null : first && came.length === 1 ? (
    <button type="button" className={styles.line} data-goes="" title={projectOf(first)} onClick={({ currentTarget }) => go(first.group.id, currentTarget.getBoundingClientRect(), first.card.id)}>
      <b>{first.group.name} needs you:</b> {KINDS[first.card.kind]}, {withoutCodeMarks(first.card.title)}
    </button>
  ) : came.length > 1 ? (
    <button
      type="button"
      className={styles.line}
      data-goes=""
      onClick={() => {
        setNotice(undefined);
        show({ is: "circle" });
      }}
    >
      <b>{needWords(groups.filter((group) => came.some((each) => each.group === group)))}</b>
    </button>
  ) : notice?.is === "away" ? (
    <p className={styles.line}>{notice.words}</p>
  ) : hinders !== undefined ? (
    <p className={styles.line} data-bad="">
      {hinders}
    </p>
  ) : isNew && hasHello ? (
    <p className={styles.line}>Tell me what you want, and I pass it to the right group.</p>
  ) : isTalking ? (
    <p className={styles.line} data-quiet="">
      What you write goes to {talk ? numberOf("conversation", talk) : "this conversation"}
    </p>
  ) : null;

  const frame = (which: "groups" | "lists") => ({ tall: open.tall === which, onTall: beside ? () => stretch(which) : undefined, onFold: () => turn(which, false), over: !beside });
  const groupsPanel = open.groups && <GroupsPanel {...frame("groups")} groups={groups} circle={<CircleButton groups={groups} on={circle} onPress={toggleCircle} />} onGroup={go} />;
  const listsPanel = open.lists && <ListsPanel {...frame("lists")} requests={requests} conversations={conversations} tab={panels.tab} onTab={(tab) => onPanels({ ...panels, tab })} lit={middle && "id" in middle ? middle.id : undefined} onOpen={openOne} />;
  const groupsLine = <GroupsLine groups={groups} news={news} onOpen={() => turn("groups", true)} />;
  const listsLine = <ListsLine data={data} onOpen={() => turn("lists", true)} />;
  const column = beside && isSideOpen;

  return (
    <OpensContext value={opens}>
      <SentPictures value={pictures}>
        <main ref={screen} className={styles.screen} data-leaving={leaving || undefined} inert={leaving} {...drop.on}>
          <div className={styles.sky} aria-hidden="true" />
          <div ref={center} className={styles.center} onWheel={wheel}>
            <div className={styles.topEdge} inert={!beside && open.groups}>
              <Tool label="Documents" pressed={popup === "documents"} onPress={() => pop("documents")}>
                <DocumentsIcon />
                {isNew && <i className={parts.dot} />}
              </Tool>
              <Tool label="Files" pressed={popup === "files"} onPress={() => pop("files")}>
                <FilesIcon />
              </Tool>
              <Tool label="Settings" pressed={popup === "settings"} onPress={() => pop("settings")}>
                <GearIcon />
              </Tool>
              {!column && (
                <span className={styles.edgeEnd}>
                  <CircleButton small={!beside} groups={groups} on={circle} onPress={toggleCircle} />
                  {groupsLine}
                </span>
              )}
            </div>
            <div
              ref={mid}
              className={styles.middle}
              onClick={({ target }) => {
                if (circle && target instanceof Element && !target.closest("button")) close();
              }}
            >
              {circle && room.h > 0 && (
                <Circle
                  groups={groups}
                  room={{ w: room.W - 24, h: room.h }}
                  mate={amid}
                  onOpen={(groupId, cardId, from) => go(groupId, from, cardId)}
                  onMore={() => {
                    onPanels({ ...panels, groups: true, lists: beside && panels.lists, tall: beside && !panels.lists ? "groups" : null });
                    if (!beside) close();
                  }}
                />
              )}
              <div className={styles.takes} data-kind={takesMiddle || undefined}>
                {popup === "documents" && <Documents host={host} edits={edits} onEdits={setEdits} onClose={closePopup} />}
                {popup === "files" && <Files host={host} onClose={closePopup} />}
                {popup === "settings" && <SettingsPopup host={host} on={on} onClose={closePopup} onProblem={setTrouble} />}
                {popup === "update" && update && <UpdateList update={update} onGotIt={gotIt} onClose={closePopup} />}
                {!popup && middle && "id" in middle && (
                  <Opened
                    key={middle.id}
                    host={host}
                    kind={middle.is}
                    id={middle.id}
                    data={data}
                    outgoing={onTheWay.filter(({ conversation }) => conversation === middle.id)}
                    drafts={drafts}
                    onDrafts={setDrafts}
                    act={inMiddle}
                    onClose={close}
                    onTrouble={setTrouble}
                    onChanged={reload}
                    onMention={(number) => {
                      setText((now) => `${now === "" || /\s$/.test(now) ? now : `${now} `}${number} `);
                      back();
                    }}
                    onCallBack={(id) => takeBack(inMiddle.run, id)}
                    onElsewhere={(id, groupId) => passTo(inMiddle.run, id, groupId)}
                    onSwitch={(id) => turnInto(inMiddle.run, id, "request")}
                    onGroup={go}
                    onBack={back}
                  />
                )}
                {!popup && middle?.is === "earlier" && <Earlier data={data} onOpen={openOne} onClose={close} />}
              </div>
              {!beside && isSideOpen && (
                <aside className={side.over} data-which={open.groups ? "groups" : "lists"}>
                  {groupsPanel}
                  {listsPanel}
                </aside>
              )}
            </div>
            <div ref={foot} className={styles.foot}>
              <div className={styles.receipts}>
                {update && popup !== "update" && <UpdateCard update={update} onAll={() => pop("update")} onGotIt={gotIt} />}
                {receipts.map((request) => (
                  <Receipt
                    key={request.id}
                    request={request}
                    groups={groups}
                    sure={above.sure?.id === request.id ? above.sure : undefined}
                    busy={above.busy}
                    onGone={() => {
                      putAway(request.id);
                    }}
                    onCallBack={() => takeBack(above.run, request.id)}
                    onSwitch={on ? () => turnInto(above.run, request.id, "conversation") : undefined}
                    onGroup={go}
                  />
                ))}
                {replied && <Replied message={replied} onGone={() => putAway(replied.id)} />}
                {latest ? (
                  <Looking words={latest.text} names={(latest.files ?? []).map(({ name }) => name)} />
                ) : (
                  question && (
                    <Asks
                      key={question.id}
                      question={question}
                      more={questions.length - 1}
                      groups={groups}
                      busy={above.busy}
                      onPick={on ? (groupId) => passTo(above.run, question.id, groupId) : undefined}
                      onAdd={on ? (list) => addAgain(question.id, list) : undefined}
                      onSwitch={on ? (to) => turnInto(above.run, question.id, to) : undefined}
                      onDrop={() => takeBack(above.run, question.id)}
                    />
                  )
                )}
              </div>
              <div className={styles.lineRow} data-form={form} data-has={line !== null || trouble !== undefined || undefined} aria-live="polite">
                {told}
                {line}
              </div>
              <Field
                host={host}
                field={field}
                text={text}
                files={files}
                off={!on}
                over={drop.over}
                placeholder={isTalking ? "Go on with this conversation" : "Tell the First Mate what you want"}
                onText={(next) => {
                  setText(next);
                  setTrouble(undefined);
                  if (next !== "") setNotice(undefined);
                }}
                onFiles={take}
                onTakeAway={takeAway}
                onSend={write}
                onUp={() => {
                  if (!middle && !popup && canLookBack) setMiddle({ is: "earlier" });
                }}
              />
            </div>
            <div className={styles.bottomEdge}>{!column && <span className={styles.edgeEnd}>{listsLine}</span>}</div>
            {room.W > 0 && <Avatar {...at} size={size} form={form} gaze={glance ?? { x: 0, y: text === "" ? 0 : 0.7 }} thinks={latest !== undefined || onTheWay.length > 0 || talk?.answering === true} asleep={!on} />}
          </div>
          {column && (
            <aside className={side.column}>
              {groupsPanel || (
                <div className={side.columnTop}>
                  <CircleButton groups={groups} on={circle} onPress={toggleCircle} />
                  {groupsLine}
                </div>
              )}
              {listsPanel || <div className={side.columnEnd}>{listsLine}</div>}
            </aside>
          )}
        </main>
        {trip && !isStill() && <Trip from={trip} />}
      </SentPictures>
    </OpensContext>
  );
}
