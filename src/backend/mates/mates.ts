// The leaders of the groups: one session for each top-level group, and everything that goes to it. The Owner's
// first message on the screen starts it; when it has ended, their next message brings it back. Nothing else opens one.
//
// What is for a Group Leader waits on disk (`mateState.ts`) until Pomade has typed it, and all that waits goes as one
// turn, behind what changed of the facts (`contextView.ts`). The Owner's words go at once, also in the middle of a turn,
// after which the agent reads them. News of the crew wakes a Group Leader that is idle, a moment after it came, so that
// what comes together is one turn; news that does not wake it goes with the next one there is. In a new run of Pomade
// nothing is sent before the Owner has acted in the group.
//
// One that was at work when Pomade quit is cut off: Continue all sends it on, and whichever turn is its next says so.
//
// On Start fresh the conversation ends there and then (`endMate.ts`) and is put away with a summary nobody waits for
// (`shelf.ts`). The Owner's next message begins another one, which gets nothing of it.
//
// Pomade gives no text of a turn, so a Group Leader's last words are asked of the Agents app once its turn has ended.

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { AGENT_PROMPT_MAX, type AgentTabChangedPayload, type AgentTabExitedPayload, type AgentTabInfo, type AgentTabsLaunchParams } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { Caller, CardDelivery, DeliveryWait } from "../../cards/api.ts";
import { endedDirections, type HeldDirection } from "../../directions/ended.ts";
import type { FoldMoment, MateAnswer, MateLine, MateSend, PastConversation } from "../../mates/api.ts";
import { afterFold, beforeFold } from "../../mates/foldTexts.ts";
import { beginLine, cutOffText, mateGuides, mateInstructions, partTexts } from "../../mates/texts.ts";
import { doingWords, MATE_REFUSALS, MATE_WAIT_WORDS, NOT_SENT_ON } from "../../mates/words.ts";
import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import { DEFAULT_LEVEL } from "../../tasks/models.ts";
import { AGENTS_APP } from "../../tasks/projectRoster.ts";
import { tabOfAgent, type WantedAgent } from "../cardAgents.ts";
import { chooseModel } from "../chooseModel.ts";
import { movedTo } from "../crewmateTabs.ts";
import { documentPathOf } from "../groupDocuments.ts";
import { mateTitle, nameTab } from "../tabNames.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { lastingWork } from "../lastingWork.ts";
import { changesSince, type Sections } from "./contextView.ts";
import { conversations } from "./conversations.ts";
import { endMate } from "./endMate.ts";
import { putFoldSettings } from "./foldSettings.ts";
import { type Item, type MateSession, type MateState, mateStates, ownersMessages, type OwnersMessages, READ_NOTHING } from "./mateState.ts";
import type { Shelf } from "./shelf.ts";

/**
 * What of the facts goes with a turn: `saved` when it is not as the conversation read it last, `turn` with this one
 * alone. `directions` are the lines of the standing directions among what is saved.
 */
export type MateFacts = { saved: Sections; turn: Record<string, unknown>; directions: readonly HeldDirection[] };

export type MateHost = Pick<HostClient, "state" | "apps"> & { agentTabs: Pick<HostClient["agentTabs"], "list" | "launch" | "resume" | "sendText" | "setTitle"> };

export type MatesOptions = {
  /** The app's machine-local state. */
  state: string;
  /** Takes the conversations that ended. */
  shelf: Shelf;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** Pomade; undefined while it is away. */
  host: () => MateHost | undefined;
  /** The top-level group's name; undefined when Pomade has no such group. */
  nameOf: (groupId: string) => Promise<string | undefined>;
  /** `since` is when the conversation read them last. */
  factsOf: (groupId: string, since: number | undefined) => Promise<MateFacts>;
  /** What the screen shows of a group's leader is not what it was. */
  changed: () => void;
  /** A session was the Group Leader's, and nothing kept here names it any more. */
  left?: (groupId: string, sessionId: string) => void;
  /** An answer on a card of a Group Leader's is on its way, or there; the id is the card's place. */
  answerChanged?: (id: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long news waits for more of it. */
  gatherMs?: number;
  /** How long after a try that failed the next one is, and after a session that could not be opened. */
  retryMs?: number;
  reopenMs?: number;
  /** The pauses before each look for the last words of a turn that ended. */
  replyMs?: readonly number[];
  /** How long Continue all waits for the first try to send one on. */
  firstTryMs?: number;
  /** How long one that was cut off works before it counts as going on. */
  workLastsMs?: number;
};

export type Mates = {
  read(groupId: string): Promise<MateAnswer>;
  /** The Owner's message from the screen. */
  send(groupId: string, text: string): Promise<MateSend>;
  /** The Owner's Start fresh. */
  startFresh(groupId: string): Promise<MateSend>;
  past(groupId: string): PastConversation[];
  /** A conversation folds in the caller's tab; what it is given to read, blank when it is no Group Leader's. */
  fold(caller: Caller, tabs: readonly AgentTabInfo[], moment: FoldMoment): Promise<string>;
  /**
   * The Owner's answer on a card of the Group Leader's; the id is the card's place. `acted` is false for one they gave in
   * an earlier run: it waits until they act in the group.
   */
  answer(groupId: string, id: string, text: string, acted?: boolean): void;
  answerOf(id: string): CardDelivery | null;
  /** Crew's news for the Group Leader; `once` names what it tells of, which is then told once. */
  news(groupId: string, text: string, told: { wakes: boolean; once?: string }): void;
  /** The Owner's Continue all, for the leader of a group or for all: those that were cut off go on. Why one has not yet, a sentence each. */
  sendOn(groupId?: string): Promise<string[]>;
  /** The Owner did something in the group: what waits for its Group Leader may go. */
  ownerActed(groupId: string): void;
  messages: OwnersMessages;
  /** The groups something is kept of. */
  groups(): string[];
  agentOf(groupId: string): WantedAgent | undefined;
  /** The sessions of the group's leader: the one that goes on, and those that ended and are not put away yet. */
  sessionsOf(groupId: string): string[];
  /** Those of its past conversations that are written down. */
  writtenDown(groupId: string): string[];
  /** The group whose Group Leader is in the caller's tab, by what Pomade says of the tab. */
  groupOf(caller: Caller, tabs: readonly AgentTabInfo[]): string | undefined;
  /** Crew is connected to this run of Pomade. */
  pomadeRuns(startId: string): void;
  /** Finds the sessions again among Pomade's tabs, and sends what may go. */
  follow(tabs: readonly AgentTabInfo[]): void;
  tabChanged(change: Pick<AgentTabChangedPayload, "tab" | "session">): void;
  /** An agent's process ended. */
  tabExited(exit: AgentTabExitedPayload): void;
  /** Pomade did not hand a launch's prompt over. */
  promptDropped(tabId: string): void;
  stop(): void;
};

/** The mode of a Group Leader: nobody sits at its terminal to answer a permission prompt. */
const MATE_MODE = "full-autonomy";
/** Leaves room in one text of Pomade's for the heads of a turn. */
const MESSAGE_MAX = 12_000;
const LAST_MESSAGE = "sessions.lastMessage";

/** Why what waits has not gone, for the Owner. */
type Wait = { why: DeliveryWait; words: string };
/** What this process knows of a group beside what it keeps. */
type Live = {
  /** What waits is being sent. */
  going?: Promise<void>;
  again: boolean;
  opening?: boolean;
  wait?: Wait;
  tab?: AgentTabInfo["state"];
  gathering?: NodeJS.Timeout;
  retry?: NodeJS.Timeout;
  reply?: NodeJS.Timeout;
  /** How often its conversation folded. */
  folds?: number;
};

const waitFor = (why: DeliveryWait, words = MATE_WAIT_WORDS[why]): Wait => ({ why, words });
const wanted = ({ tabId, sessionId }: MateSession): WantedAgent => ({ tabId, sessionId: sessionId ?? null });
const isOwners = ({ kind }: Item): boolean => kind !== "news";
const wakes = (item: Item): boolean => item.kind === "news" && item.wakes;

export function mates({ state, shelf, workspace, host, nameOf, factsOf, changed, left = () => {}, answerChanged = () => {}, say, now = Date.now, gatherMs = 3000, retryMs = 10_000, reopenMs = 60_000, replyMs = [0, 1000, 2000, 4000, 8000], firstTryMs = 5000, workLastsMs }: MatesOptions): Mates {
  const states = mateStates(state, say);
  const messages = ownersMessages(workspace);
  const past = conversations(workspace);
  const live = new Map<string, Live>();
  let run: string | undefined;
  let stopped = false;

  const liveOf = (groupId: string): Live => {
    const known = live.get(groupId) ?? { again: false };
    live.set(groupId, known);
    return known;
  };
  const edit = (groupId: string, fields: Partial<MateState>): MateState => {
    const next = { ...states.read(groupId), ...fields };
    states.put(groupId, next);
    return next;
  };
  const waits = (groupId: string, wait: Wait | undefined): void => {
    const known = liveOf(groupId);
    if (known.wait?.why === wait?.why && known.wait?.words === wait?.words) return;
    if (wait) known.wait = wait;
    else delete known.wait;
    changed();
    for (const item of states.read(groupId).waiting) if (item.kind === "answer") answerChanged(item.id);
  };
  const later = (groupId: string, ms: number): void => {
    const known = liveOf(groupId);
    clearTimeout(known.retry);
    if (stopped) return;
    known.retry = setTimeout(() => void go(groupId), ms);
  };

  const guidesFolder = join(state, "first-mate");
  /** The instructions and the guides, as this version of Crew has them. */
  const putInstructions = (): string => {
    mkdirSync(join(guidesFolder, "guides"), { recursive: true });
    for (const [name, text] of Object.entries(mateGuides())) writeWhole(join(guidesFolder, "guides", `${name}.md`), `${text}\n`);
    const file = join(guidesFolder, "first-mate.md");
    writeWhole(file, mateInstructions(join(guidesFolder, "guides")));
    return file;
  };

  /**
   * How every session of a Group Leader runs, a new one and one that is brought back. Its folder is the group's own, so
   * what an agent reads from its folder's settings is each Group Leader's own too.
   */
  const place = (groupId: string): Pick<AgentTabsLaunchParams, "groupId" | "cwd" | "mode" | "background"> => {
    const cwd = dirname(documentPathOf(groupId));
    mkdirSync(join(workspace, cwd), { recursive: true });
    putFoldSettings(join(workspace, cwd), say);
    return { groupId, cwd, mode: MATE_MODE, background: true };
  };

  /** The items as one turn of the conversation, behind its facts; `view` is what it has read then. */
  const turnOf = async (groupId: string, name: string, items: readonly Item[]): Promise<{ text: string; read: Required<Pick<MateState, "view" | "readAt" | "directions">> }> => {
    const { session, view: before, readAt, directions: toldOf, cutOff } = states.read(groupId);
    const begun = session?.begun === true;
    const at = now();
    const { saved, turn, directions } = await factsOf(groupId, begun ? readAt : undefined);
    const { told, view } = changesSince(begun ? before : undefined, saved);
    const ended = begun ? endedDirections(toldOf, directions) : undefined;
    if (ended !== undefined && typeof told.standing_directions === "string") told.standing_directions = `${ended}\n\n${told.standing_directions}`;
    // One that begins has nothing to go on with.
    const cut = begun && cutOff ? [cutOffText(items.some(isOwners))] : [];
    const news = [...cut, ...items.flatMap((item) => (item.kind === "news" ? [item.text] : []))];
    const parts = {
      begin: begun ? "" : beginLine(name, putInstructions()),
      context: partTexts.context({ ...told, ...turn }),
      news: news.length > 0 ? partTexts.news(news) : "",
    };
    const owners = items.flatMap((item) => (item.kind === "message" ? [partTexts.message(item.id, item.text)] : item.kind === "answer" ? [partTexts.answer(item.text)] : []));
    const whole = (): string => [parts.begin, parts.context, parts.news, ...owners].filter((part) => part !== "").join("\n\n");
    for (const head of (["context", "news"] as ("context" | "news")[]).sort((a, b) => parts[b].length - parts[a].length)) {
      if (whole().length <= AGENT_PROMPT_MAX || parts[head] === "") continue;
      const file = join(state, "first-mates", groupId, `${head}-${at}.md`);
      mkdirSync(dirname(file), { recursive: true });
      writeWhole(file, `${parts[head]}\n`);
      parts[head] = partTexts.inFile(head, file);
    }
    return { text: whole(), read: { view, readAt: at, directions } };
  };

  /** As many of the items as one turn takes: all of them, but for a pile of the Owner's words. */
  const taken = (items: readonly Item[]): Item[] => {
    let room = MESSAGE_MAX;
    const cut = items.findIndex((item, index) => {
      room -= isOwners(item) ? item.text.length : 0;
      return index > 0 && room < 0;
    });
    return items.slice(0, cut < 0 ? undefined : cut);
  };

  /** The items have reached the conversation. */
  const reached = (groupId: string, items: readonly Item[], fields: Partial<MateState>): void => {
    const { waiting, answered } = states.read(groupId);
    const answers = items.filter(({ kind }) => kind === "answer").map((item) => (item as Extract<Item, { kind: "answer" }>).id);
    edit(groupId, { waiting: waiting.filter((item) => !items.includes(item)), answered: { ...answered, ...Object.fromEntries(answers.map((id) => [id, now()])) }, cutOff: undefined, ...fields });
    waits(groupId, undefined);
    for (const id of answers) answerChanged(id);
    changed();
    say(`the Group Leader of ${groupId} was given ${items.length} of what waited for it`);
  };

  const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

  /** Opens the ended session again; "gone" when there is nothing to open. */
  const bringBack = async (pomade: MateHost, groupId: string, { agentId, sessionId = "", model, effort }: MateSession): Promise<string | "gone" | Wait> => {
    try {
      const { tabId } = await pomade.agentTabs.resume({ ...place(groupId), agentId, sessionId, ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}) });
      return tabId;
    } catch (error) {
      if (!(error instanceof HostError)) return waitFor("no-pomade");
      if (error.code === "not-found") return "gone";
      return waitFor("failed", `Its session was not opened again. ${wordsOf(error)}`);
    }
  };

  /** A new session is open. */
  const opened = (groupId: string, items: readonly Item[], session: MateSession, more: Partial<MateState> = {}): void => reached(groupId, items, { session, launching: undefined, handed: [...items], ...more });

  /** Types a text to the session; why it was not typed, or undefined once it is. */
  const sendTo = async (pomade: MateHost, groupId: string, { tabId, sessionId }: MateSession, text: string): Promise<Wait | undefined> => {
    try {
      const sent = await pomade.agentTabs.sendText({ tabId, text, ...(sessionId !== undefined ? { sessionId } : {}) });
      return sent.sent ? undefined : waitFor(sent.reason);
    } catch (error) {
      if (error instanceof HostError && error.code !== "not-ready" && error.code !== "not-found") say(`a text for the Group Leader of ${groupId} was refused: ${error.code}: ${error.message}`);
      return waitFor(!(error instanceof HostError) ? "no-pomade" : error.code === "not-ready" ? "not-ready" : error.code === "not-found" ? "closed" : "failed");
    }
  };

  /** A launch Pomade was asked for while it went away: its tab, when it came about. */
  const adopt = (groupId: string, tabs: readonly AgentTabInfo[]): void => {
    const { launching, waiting } = states.read(groupId);
    if (!launching) return;
    const { tabs: before, items, ...runsOn } = launching;
    const tab = tabs.find((each) => each.groupId === groupId && !before.includes(each.tabId));
    edit(groupId, { launching: undefined });
    if (!tab) return;
    opened(groupId, waiting.slice(0, items), { ...runsOn, tabId: tab.tabId, ...(tab.sessionId !== null ? { sessionId: tab.sessionId } : {}), begun: true }, READ_NOTHING);
  };

  const putAway = (ended: Parameters<Shelf["put"]>[0][number]): void => {
    shelf.put([ended]);
    shelf.go();
  };

  const begin = async (pomade: MateHost, groupId: string, name: string): Promise<Wait | undefined> => {
    // The crewmates' settings say which agents and models there are; none of them is on Group Leaders.
    const chosen = await chooseModel({ host: pomade, say, now }, { projectId: WORKSPACE_OWNER_ID, level: DEFAULT_LEVEL });
    if (!chosen.ok) return waitFor("failed", chosen.reason);
    const { agentId, model, effort } = chosen.runsOn;
    const runsOn = { agentId, ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}) };
    const { handed = [], waiting, session } = states.read(groupId);
    if (session?.sessionId !== undefined) putAway({ groupId, sessionId: session.sessionId, at: now() });
    // What the last launch had goes again when that conversation never began.
    edit(groupId, { session: undefined, ...READ_NOTHING, handed: undefined, waiting: [...handed, ...waiting] });
    const items = taken(states.read(groupId).waiting);
    const { text, read } = await turnOf(groupId, name, items);
    edit(groupId, { launching: { ...runsOn, tabs: (await pomade.agentTabs.list()).map(({ tabId }) => tabId), items: items.length } });
    try {
      const { tabId } = await pomade.agentTabs.launch({ ...place(groupId), ...runsOn, prompt: text });
      opened(groupId, items, { ...runsOn, tabId, begun: true }, read);
      await nameTab(pomade, tabId, mateTitle(name), say);
      return undefined;
    } catch (error) {
      // Pomade went away while it answered: the tab may be open, which `follow` finds out.
      if (!(error instanceof HostError)) return waitFor("no-pomade");
      edit(groupId, { launching: undefined });
      if (error.code === "invalid-params" && error.message.includes("mode")) return waitFor("failed", `The agent "${agentId}" cannot be a Group Leader: Full autonomy is off in its profile. (Pomade: ${error.message})`);
      return waitFor("failed", `Pomade did not open its session: ${error.message}`);
    }
  };

  /** Sends what waits for the group's leader, as far as it may go now. */
  const step = async (groupId: string): Promise<void> => {
    const known = liveOf(groupId);
    const pomade = host();
    if (pomade && run !== undefined && states.read(groupId).launching) adopt(groupId, await pomade.agentTabs.list());
    const { waiting, actedIn, cutOff } = states.read(groupId);
    const owners = waiting.some(isOwners) || cutOff?.goesOn === true;
    if (!owners && !waiting.some(wakes)) return;
    if (!pomade || run === undefined) return waits(groupId, waitFor("no-pomade"));
    if (actedIn !== run) return waits(groupId, waitFor("held"));
    const name = await nameOf(groupId);
    if (name === undefined) return waits(groupId, waitFor("failed", MATE_REFUSALS.noGroup));
    const tabs = await pomade.agentTabs.list();
    let { session } = states.read(groupId);
    const tab = session && tabOfAgent(wanted(session), tabs);
    const isOpen = tab !== undefined && tab.state !== "exited";
    // News alone brings no session back and breaks into no turn: the tab's next change tries it again.
    if (!owners && (!isOpen || tab.state !== "idle" || known.gathering !== undefined)) return;
    const items = taken(waiting);

    if (!isOpen) {
      known.opening = true;
      changed();
      try {
        const back = session?.sessionId === undefined ? "gone" : await bringBack(pomade, groupId, session);
        if (typeof back !== "string") {
          waits(groupId, back);
          return later(groupId, reopenMs);
        }
        if (back === "gone") {
          const wait = await begin(pomade, groupId, name);
          if (wait) {
            waits(groupId, wait);
            later(groupId, reopenMs);
          } else known.again = true;
          return;
        }
        session = edit(groupId, { session: { ...(session as MateSession), tabId: back } }).session;
      } finally {
        delete known.opening;
      }
    }
    if (!session) return;
    const { folds } = known;
    const { text, read } = await turnOf(groupId, name, items);
    const refused = await sendTo(pomade, groupId, session, text);
    if (refused) {
      waits(groupId, refused);
      return later(groupId, retryMs);
    }
    const { session: current = session } = states.read(groupId);
    reached(groupId, items, { session: { ...current, begun: true }, ...read, ...(known.folds === folds ? {} : { view: undefined }) });
    known.again = true;
  };

  /** One text at a time for a group, so nothing is sent twice. */
  const go = async (groupId: string): Promise<void> => {
    const known = liveOf(groupId);
    known.again = true;
    known.going ??= goAll(groupId, known);
    await known.going;
  };
  const goAll = async (groupId: string, known: Live): Promise<void> => {
    while (known.again && !stopped) {
      known.again = false;
      await step(groupId).catch((error: unknown) => {
        say(`the Group Leader of ${groupId} was not given what waits for it: ${wordsOf(error)}`);
        waits(groupId, waitFor("failed"));
        later(groupId, retryMs);
      });
    }
    delete known.going;
  };

  const ownerActed = (groupId: string): void => {
    if (run === undefined) return;
    if (states.read(groupId).actedIn !== run) {
      // One that has no Group Leader and nothing waiting is kept nothing of.
      if (!states.groups().includes(groupId)) return;
      edit(groupId, { actedIn: run });
    }
    void go(groupId);
  };

  /** Asks for the Group Leader's last words, more than once: the Agents app reads them from a file that is still being written. */
  const readReply = (groupId: string, looks: readonly number[] = replyMs): void => {
    const known = liveOf(groupId);
    clearTimeout(known.reply);
    const [pause, ...rest] = looks;
    if (pause === undefined || stopped) return;
    known.reply = setTimeout(() => {
      const { session, reply } = states.read(groupId);
      const pomade = host();
      // A turn under way has no last words yet.
      if (!pomade || session?.sessionId === undefined || known.tab !== "idle") return;
      pomade.apps
        .call(AGENTS_APP, LAST_MESSAGE, { id: session.sessionId })
        .then((answer: unknown) => {
          const { message } = (answer ?? {}) as { message?: { text?: unknown; at?: unknown } | null };
          if (typeof message?.text !== "string") return;
          const at = typeof message.at === "string" ? Date.parse(message.at) : Number.NaN;
          // With no time told, only other words are later ones.
          if (reply && (Number.isNaN(at) ? message.text === reply.text : at <= reply.at)) return;
          edit(groupId, { reply: { text: message.text, at: Number.isNaN(at) ? now() : at } });
          changed();
        })
        .catch((error: unknown) => say(`the last words of the Group Leader of ${groupId} could not be read: ${wordsOf(error)}`))
        .finally(() => readReply(groupId, rest));
    }, pause);
  };

  /** One that was cut off goes on by itself, as after the Owner's words in its terminal. */
  const lasting = lastingWork((groupId) => {
    if (!states.read(groupId).cutOff) return;
    edit(groupId, { cutOff: undefined });
    changed();
  }, workLastsMs);
  /** Keeps whether it is on a turn. One that ends with its session is told by `tabExited`, or by the next run of Pomade. */
  const noteWork = (groupId: string, state: AgentTabInfo["state"]): void => {
    const { atWork, cutOff } = states.read(groupId);
    lasting.seen(groupId, cutOff !== undefined && state === "working");
    if (state === "exited") return;
    const works = state === "idle" ? undefined : run;
    if (atWork !== works) edit(groupId, { atWork: works });
  };
  /** Pomade quit, or did since. */
  const cutShort = (groupId: string): void => {
    edit(groupId, { atWork: undefined, cutOff: {} });
    changed();
  };

  /** What a change of a tab, or a first look at it, says of a group's session. */
  const seen = (groupId: string, change: Pick<AgentTabChangedPayload, "tab" | "session">): void => {
    const { session, handed } = states.read(groupId);
    if (!session) return;
    const moved = movedTo(session, change);
    if (moved) {
      // A cleared conversation has read nothing; a fork has read all its parent had.
      const isNew = session.sessionId !== undefined && moved.sessionId !== session.sessionId && change.session?.cause !== "fork";
      if (!isNew && session.sessionId !== undefined && moved.sessionId !== session.sessionId) left(groupId, session.sessionId);
      edit(groupId, { session: isNew ? { ...moved, begun: false } : moved, ...(isNew ? READ_NOTHING : {}) });
      if (isNew && session.sessionId !== undefined) {
        // The conversation is another one already.
        edit(groupId, { cutOff: undefined });
        putAway({ groupId, sessionId: session.sessionId, at: now() });
      }
    }
    const { session: current = session } = states.read(groupId);
    if (!tabOfAgent(wanted(current), [change.tab])) return;
    if (handed && change.tab.sessionId !== null) edit(groupId, { handed: undefined });
    noteWork(groupId, change.tab.state);
    const known = liveOf(groupId);
    const before = known.tab;
    known.tab = change.tab.state;
    if (moved || before !== change.tab.state) changed();
    if (change.tab.state === "idle" && before !== "idle") readReply(groupId);
    void go(groupId);
  };

  const exchangeOf = (groupId: string): MateLine[] => {
    const { waiting, reply, endedAt = 0 } = states.read(groupId);
    const { wait } = liveOf(groupId);
    const untold = new Set(waiting.flatMap((item) => (item.kind === "message" ? [item.id] : [])));
    const all = messages.all(groupId);
    const shown = all.filter(({ id, at }, index) => untold.has(id) || (index === all.length - 1 && at > endedAt));
    const lines = shown.map(({ id, at, text }) => ({ at, line: { who: "you" as const, text, ...(wait && untold.has(id) ? { waits: wait.words } : {}) } }));
    return [...(reply ? [{ at: reply.at, line: { who: "mate" as const, text: reply.text } }] : []), ...lines].sort((a, b) => a.at - b.at).map(({ line }) => line);
  };

  const groupOf: Mates["groupOf"] = ({ tabId }, tabs) => {
    const tab = tabs.find((each) => each.tabId === tabId);
    if (!tab) return undefined;
    return states.groups().find((groupId) => {
      const { session } = states.read(groupId);
      return session !== undefined && tabOfAgent(wanted(session), [tab]) !== undefined;
    });
  };

  return {
    messages,
    groups: states.groups,
    async read(groupId) {
      const { session } = states.read(groupId);
      const tabs = session && (await host()?.agentTabs.list().catch(() => undefined));
      const tab = session && tabs && tabOfAgent(wanted(session), tabs);
      const { waiting, actedIn, cutOff } = states.read(groupId);
      const held = run !== undefined && actedIn !== run;
      // The Owner's own words, on their way, send it on too.
      const isCut = cutOff !== undefined && (held || !waiting.some(isOwners));
      const newsWaits = waiting.some(wakes) && (tab === undefined || tab.state === "exited" || held);
      const { opening = false } = liveOf(groupId);
      return { doing: doingWords({ known: session !== undefined, state: tab?.state, opening, cutOff: isCut, newsWaits }), ...(isCut ? { cutOff: true } : {}), ...(tab ? { tabId: tab.tabId } : {}), exchange: exchangeOf(groupId) };
    },
    async send(groupId, given) {
      const text = given.trim();
      const refuse = (reason: string): MateSend => ({ status: "refused", reason });
      if (text.replace(/\p{Cc}/gu, "").trim() === "") return refuse(MATE_REFUSALS.blank);
      if (text.length > MESSAGE_MAX) return refuse(MATE_REFUSALS.tooLong(MESSAGE_MAX));
      if ((await nameOf(groupId)) === undefined) return refuse(MATE_REFUSALS.noGroup);
      const { id } = messages.add(groupId, text, now());
      edit(groupId, { waiting: [...states.read(groupId).waiting, { kind: "message", id, text }] });
      changed();
      ownerActed(groupId);
      return { status: "done" };
    },
    async startFresh(groupId) {
      const refuse = (reason: string): MateSend => ({ status: "refused", reason });
      if ((await nameOf(groupId)) === undefined) return refuse(MATE_REFUSALS.noGroup);
      const known = liveOf(groupId);
      const going = (): Promise<void> | undefined => known.going;
      let tabs: readonly AgentTabInfo[] = [];
      do {
        // A text on its way decides first whose it is.
        while (going()) await going();
        const pomade = host();
        if (run === undefined || !pomade) return refuse(MATE_REFUSALS.noPomade);
        tabs = await pomade.agentTabs.list();
      } while (going());
      const { session, launching } = states.read(groupId);
      if (!session && !launching) return refuse(MATE_REFUSALS.nothingToEnd);
      const tab = session && tabOfAgent(wanted(session), tabs);
      if (tab?.state === "working" || tab?.state === "needs-you") return refuse(MATE_REFUSALS.onTurn);
      endMate({ states, shelf, now }, groupId, tabs);
      for (const timer of [known.retry, known.reply]) clearTimeout(timer);
      live.set(groupId, { again: false, ...(known.gathering !== undefined ? { gathering: known.gathering } : {}) });
      shelf.go();
      changed();
      ownerActed(groupId);
      return { status: "done" };
    },
    past: (groupId) => past.list(groupId, states.read(groupId).session?.sessionId),
    async fold(caller, tabs, moment) {
      const groupId = groupOf(caller, tabs);
      const group = groupId === undefined ? undefined : await nameOf(groupId);
      if (groupId === undefined || group === undefined) return "";
      if (moment === "before") return beforeFold();
      if (moment === "after") {
        const document = documentPathOf(groupId);
        return afterFold({ group, instructions: putInstructions(), document: { file: join(workspace, document), text: whenThere(() => readFileSync(join(workspace, document), "utf8")) ?? "" } });
      }
      // It has the facts no more, so its next turn brings all of them.
      liveOf(groupId).folds = (liveOf(groupId).folds ?? 0) + 1;
      edit(groupId, { view: undefined });
      return "";
    },
    answer(groupId, id, text, acted = true) {
      edit(groupId, { waiting: [...states.read(groupId).waiting, { kind: "answer", id, text }] });
      if (acted) ownerActed(groupId);
      else void go(groupId);
    },
    answerOf(id) {
      for (const groupId of states.groups()) {
        const { waiting, answered } = states.read(groupId);
        if (waiting.some((item) => item.kind === "answer" && item.id === id)) {
          const { why, words } = liveOf(groupId).wait ?? waitFor("sending");
          return { status: "waiting", why, reason: words };
        }
        const at = answered[id];
        if (at !== undefined) return { status: "delivered", at };
      }
      return null;
    },
    news(groupId, text, { wakes, once }) {
      const { waiting, told } = states.read(groupId);
      if (once !== undefined && told.includes(once)) return;
      edit(groupId, { waiting: [...waiting, { kind: "news", text, wakes }], ...(once !== undefined ? { told: [...told, once] } : {}) });
      const known = liveOf(groupId);
      if (!wakes || known.gathering !== undefined || stopped) return;
      known.gathering = setTimeout(() => {
        delete known.gathering;
        void go(groupId);
      }, gatherMs);
    },
    async sendOn(only) {
      const cut = states.groups().filter((groupId) => (only === undefined || groupId === only) && states.read(groupId).cutOff);
      const left = await Promise.all(
        cut.map(async (groupId) => {
          edit(groupId, { cutOff: { goesOn: true } });
          ownerActed(groupId);
          let timer: NodeJS.Timeout | undefined;
          await Promise.race([liveOf(groupId).going, new Promise((done) => (timer = setTimeout(done, firstTryMs)))]);
          clearTimeout(timer);
          const { wait } = liveOf(groupId);
          return states.read(groupId).cutOff && wait ? [`${NOT_SENT_ON} ${wait.words}`] : [];
        }),
      );
      return left.flat();
    },
    ownerActed,
    agentOf(groupId) {
      const { session } = states.read(groupId);
      return session && wanted(session);
    },
    sessionsOf(groupId) {
      const { session } = states.read(groupId);
      return [...(session?.sessionId === undefined ? [] : [session.sessionId]), ...shelf.sessions(groupId)];
    },
    writtenDown: past.sessions,
    groupOf,
    pomadeRuns(startId) {
      run = startId;
      for (const groupId of states.groups()) {
        // Crew stopped while it ended this one.
        const { session } = states.read(groupId);
        if (session && shelf.has(session)) endMate({ states, shelf, now }, groupId, []);
        const { atWork, cutOff, actedIn } = states.read(groupId);
        if (atWork !== undefined && atWork !== startId) cutShort(groupId);
        // A press of the last run does not count in this one.
        else if (cutOff?.goesOn && actedIn !== startId) edit(groupId, { cutOff: {} });
      }
    },
    follow(tabs) {
      for (const groupId of states.groups()) {
        for (const tab of tabs) seen(groupId, { tab });
        const { session, atWork } = states.read(groupId);
        const tab = session && tabOfAgent(wanted(session), tabs);
        // Its session ended in this run while Crew was away, and no quit did that.
        if (atWork !== undefined && (tab === undefined || tab.state === "exited")) edit(groupId, { atWork: undefined });
        void go(groupId);
      }
      shelf.ready();
    },
    tabChanged(change) {
      for (const groupId of states.groups()) {
        seen(groupId, change);
      }
      // What kept its tab open may be over.
      if (shelf.has({ tabId: change.tab.tabId, sessionId: change.tab.sessionId ?? undefined })) shelf.go();
    },
    tabExited({ tabId, sessionId, reason }) {
      for (const groupId of states.groups()) {
        const { session, atWork } = states.read(groupId);
        // Another conversation in its tab is not the Group Leader.
        if (atWork === undefined || session?.tabId !== tabId || (sessionId !== null && session.sessionId !== undefined && session.sessionId !== sessionId)) continue;
        if (reason === "quit") cutShort(groupId);
        else edit(groupId, { atWork: undefined });
      }
    },
    promptDropped(tabId) {
      for (const groupId of states.groups()) {
        const { session, handed, waiting } = states.read(groupId);
        if (session?.tabId !== tabId || !handed) continue;
        edit(groupId, { session: { ...session, begun: false }, handed: undefined, waiting: [...handed, ...waiting], ...READ_NOTHING });
        void go(groupId);
      }
    },
    stop() {
      stopped = true;
      lasting.stop();
      for (const { gathering, retry, reply } of live.values()) for (const timer of [gathering, retry, reply]) clearTimeout(timer);
    },
  };
}
