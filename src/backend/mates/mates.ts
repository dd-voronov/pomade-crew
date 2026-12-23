// The first mates of the groups: one session for each top-level group, and everything that goes to it. The Owner's
// first message on the screen starts it; when it has ended, their next message brings it back. Nothing else opens one.
//
// What is for a first mate waits on disk (`mateState.ts`) until Pomade has typed it, and all that waits goes as one
// turn, behind what changed of the facts (`contextView.ts`). The Owner's words go at once, also in the middle of a turn,
// after which the agent reads them. News of the crew wakes a first mate that is idle, a moment after it came, so that
// what comes together is one turn; news that does not wake it goes with the next one there is. In a new run of Pomade
// nothing is sent before the Owner has acted in the group.
//
// One that was at work when Pomade quit is cut off: Continue all sends it on, and whichever turn is its next says so.
//
// On Start fresh the conversation writes a summary and another one begins with it (`T-033`). An agent of Claude Code's
// folds, on Crew's words for the summary, and says so by `pomade-crew-fold`; another agent, or one whose fold gave none,
// is asked in words. What comes meanwhile waits for the new conversation, and only once that is open does the old one's
// tab close. With no summary, or no new session, the old one simply goes on.
//
// Pomade gives no text of a turn, so a first mate's last words are asked of the Agents app once its turn has ended.

import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import { AGENT_PROMPT_MAX, type AgentTabChangedPayload, type AgentTabExitedPayload, type AgentTabInfo, type AgentTabsLaunchParams } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { Caller, CardDelivery, DeliveryWait } from "../../cards/api.ts";
import type { FoldMoment, MateAnswer, MateLine, MateSend, PastConversation } from "../../mates/api.ts";
import { afterFold, askSummary, beforeFold } from "../../mates/foldTexts.ts";
import { beginLine, cutOffText, mateGuides, mateInstructions, partTexts } from "../../mates/texts.ts";
import { type Doing, doingWords, FRESH_WAITS, MATE_REFUSALS, MATE_WAIT_WORDS, NOT_SENT_ON } from "../../mates/words.ts";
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
import { changesSince, type Sections, type View } from "./contextView.ts";
import { conversations, readTranscript } from "./conversations.ts";
import { putFoldSettings } from "./foldSettings.ts";
import { type Ended, type Item, type MateSession, type MateState, mateStates, ownersMessages, type OwnersMessages } from "./mateState.ts";

/** What of the facts goes with a turn: `saved` when it is not as the conversation read it last, `turn` with this one alone. */
export type MateFacts = { saved: Sections; turn: Record<string, unknown> };

export type MateHost = Pick<HostClient, "state" | "apps"> & { agentTabs: Pick<HostClient["agentTabs"], "list" | "launch" | "resume" | "sendText" | "setTitle" | "close"> };

export type MatesOptions = {
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** Pomade; undefined while it is away. */
  host: () => MateHost | undefined;
  /** The top-level group's name; undefined when Pomade has no such group. */
  nameOf: (groupId: string) => Promise<string | undefined>;
  /** `since` is when the conversation read them last. */
  factsOf: (groupId: string, since: number | undefined) => Promise<MateFacts>;
  /** What the screen shows of a group's first mate is not what it was. */
  changed: () => void;
  /** A session was the first mate's, and nothing kept here names it any more. */
  left?: (groupId: string, sessionId: string) => void;
  /** An answer on a card of a first mate's is on its way, or there; the id is the card's place. */
  answerChanged?: (id: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long news waits for more of it. */
  gatherMs?: number;
  /** How long after a try that failed the next one is, and after a session that could not be opened. */
  retryMs?: number;
  reopenMs?: number;
  /** How long an agent that was asked for a summary rests without one before Crew takes it that none comes. */
  restMs?: number;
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
  /** A conversation folds in the caller's tab; what it is given to read, blank when it is no first mate's. */
  fold(caller: Caller, tabs: readonly AgentTabInfo[], moment: FoldMoment, summary: string | undefined): Promise<string>;
  /**
   * The Owner's answer on a card of the first mate's; the id is the card's place. `acted` is false for one they gave in
   * an earlier run: it waits until they act in the group.
   */
  answer(groupId: string, id: string, text: string, acted?: boolean): void;
  answerOf(id: string): CardDelivery | null;
  /** Crew's news for the first mate; `once` names what it tells of, which is then told once. */
  news(groupId: string, text: string, told: { wakes: boolean; once?: string }): void;
  /** The Owner's Continue all, for the first mate of a group or for all: those that were cut off go on. Why one has not yet, a sentence each. */
  sendOn(groupId?: string): Promise<string[]>;
  /** The Owner did something in the group: what waits for its first mate may go. */
  ownerActed(groupId: string): void;
  messages: OwnersMessages;
  /** The groups something is kept of. */
  groups(): string[];
  agentOf(groupId: string): WantedAgent | undefined;
  /** The sessions of the group's first mate: the one that goes on, and those that ended and are not put away yet. */
  sessionsOf(groupId: string): string[];
  /** Those of its past conversations that are written down. */
  writtenDown(groupId: string): string[];
  /** The group whose first mate is in the caller's tab, by what Pomade says of the tab. */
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

/** The mode of a first mate: nobody sits at its terminal to answer a permission prompt. */
const MATE_MODE = "full-autonomy";
/** Leaves room in one text of Pomade's for the heads of a turn. */
const MESSAGE_MAX = 12_000;
const LAST_MESSAGE = "sessions.lastMessage";
const SESSION = "sessions.get";
/** Claude Code's own command. */
const FOLD_NOW = "/compact";
const NO_SUMMARY = "it wrote no summary.";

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
  /** Runs while an agent asked for a summary rests without one; `rested` once it has for long. */
  rest?: NodeJS.Timeout | undefined;
  rested?: boolean;
  /** Why the last Start fresh came to nothing. */
  notFresh?: string;
  /** How often its conversation folded. */
  folds?: number;
  puttingAway?: boolean;
  putAway?: NodeJS.Timeout;
};

const waitFor = (why: DeliveryWait, words = MATE_WAIT_WORDS[why]): Wait => ({ why, words });
const wanted = ({ tabId, sessionId }: MateSession): WantedAgent => ({ tabId, sessionId: sessionId ?? null });
const isOwners = ({ kind }: Item): boolean => kind !== "news";
const wakes = (item: Item): boolean => item.kind === "news" && item.wakes;

export function mates({ state, workspace, host, nameOf, factsOf, changed, left = () => {}, answerChanged = () => {}, say, now = Date.now, gatherMs = 3000, retryMs = 10_000, reopenMs = 60_000, restMs = 60_000, replyMs = [0, 1000, 2000, 4000, 8000], firstTryMs = 5000, workLastsMs }: MatesOptions): Mates {
  const states = mateStates(state, say);
  const messages = ownersMessages(workspace);
  const past = conversations(workspace);
  const live = new Map<string, Live>();
  let run: string | undefined;
  let stopped = false;
  /** For after an await, where the compiler takes an earlier look at `stopped` to hold still. */
  const hasStopped = (): boolean => stopped;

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
   * How every session of a first mate runs, a new one and one that is brought back. Its folder is the group's own, so
   * what an agent reads from its folder's settings is each first mate's own too.
   */
  const place = (groupId: string): Pick<AgentTabsLaunchParams, "groupId" | "cwd" | "mode" | "background"> => {
    const cwd = dirname(documentPathOf(groupId));
    mkdirSync(join(workspace, cwd), { recursive: true });
    putFoldSettings(join(workspace, cwd), say);
    return { groupId, cwd, mode: MATE_MODE, background: true };
  };

  /** The items as one turn of the conversation, behind its facts; `view` is what it has read then. */
  const turnOf = async (groupId: string, name: string, items: readonly Item[]): Promise<{ text: string; view: View; at: number }> => {
    const { session, view: before, readAt, fresh, summary, cutOff } = states.read(groupId);
    const begun = session?.begun === true && !fresh?.ready;
    const at = now();
    const { saved, turn } = await factsOf(groupId, begun ? readAt : undefined);
    const { told, view } = changesSince(begun ? before : undefined, saved);
    // One that begins has nothing to go on with.
    const cut = begun && cutOff ? [cutOffText(items.some(isOwners))] : [];
    const news = [...cut, ...items.flatMap((item) => (item.kind === "news" ? [item.text] : []))];
    const parts = {
      begin: begun ? "" : beginLine(name, putInstructions()),
      summary: begun || summary === undefined ? "" : partTexts.summary(summary),
      context: partTexts.context({ ...told, ...turn }),
      news: news.length > 0 ? partTexts.news(news) : "",
    };
    const owners = items.flatMap((item) => (item.kind === "message" ? [partTexts.message(item.id, item.text)] : item.kind === "answer" ? [partTexts.answer(item.text)] : []));
    const whole = (): string => [parts.begin, parts.summary, parts.context, parts.news, ...owners].filter((part) => part !== "").join("\n\n");
    for (const head of (["context", "news", "summary"] as ("context" | "news" | "summary")[]).sort((a, b) => parts[b].length - parts[a].length)) {
      if (whole().length <= AGENT_PROMPT_MAX || parts[head] === "") continue;
      const file = join(state, "first-mates", groupId, `${head}-${at}.md`);
      mkdirSync(dirname(file), { recursive: true });
      writeWhole(file, `${parts[head]}\n`);
      parts[head] = partTexts.inFile(head, file);
    }
    return { text: whole(), view, at };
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
    say(`the first mate of ${groupId} was given ${items.length} of what waited for it`);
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

  /** Writes the ended conversations down and closes the tabs they left. What does not work now is tried again. */
  const putAway = async (groupId: string): Promise<void> => {
    const known = liveOf(groupId);
    if (known.puttingAway) return;
    known.puttingAway = true;
    clearTimeout(known.putAway);
    for (const each of states.read(groupId).ended ?? []) {
      const pomade = host();
      const name = pomade && (await nameOf(groupId).catch(() => undefined));
      if (!pomade || name === undefined || stopped) break;
      const kept = each.kept === true || (await writeDown(pomade, groupId, name, each));
      const closed = each.tabId === undefined || (await closeLeft(pomade, each.tabId));
      if (hasStopped()) break;
      const { ended = [] } = states.read(groupId);
      const { tabId, ...rest } = each;
      const still = kept && closed ? [] : [{ ...rest, kept, ...(closed || tabId === undefined ? {} : { tabId }) }];
      edit(groupId, { ended: ended.flatMap((other) => (other.sessionId === each.sessionId ? still : [other])) });
      if (kept) changed();
    }
    known.puttingAway = false;
    const { ended = [] } = states.read(groupId);
    if (!stopped && ended.length > 0) known.putAway = setTimeout(() => void putAway(groupId), ended.some(({ tabId }) => tabId !== undefined) ? retryMs : reopenMs);
  };

  /** False when it has to be tried again. */
  const writeDown = async (pomade: MateHost, groupId: string, group: string, { sessionId, at, summary }: Ended): Promise<boolean> => {
    try {
      const answer = (await pomade.apps.call(AGENTS_APP, SESSION, { id: sessionId }).catch((error: unknown) => {
        if (error instanceof HostError && error.code === "not-found") return undefined;
        throw error;
      })) as { session?: { summary?: { transcript?: unknown } } } | undefined;
      const transcript = answer?.session?.summary?.transcript;
      const said = typeof transcript === "string" ? await readTranscript(transcript) : [];
      if (said.length === 0 && summary === undefined) left(groupId, sessionId);
      else past.keep(groupId, { sessionId, group, said, summary, endedAt: at });
      return true;
    } catch (error) {
      say(`a past conversation of the first mate of ${groupId} was not written down yet: ${wordsOf(error)}`);
      return false;
    }
  };

  const closeLeft = async (pomade: MateHost, tabId: string): Promise<boolean> => {
    try {
      const answer = await pomade.agentTabs.close(tabId, { endBackgroundWork: true });
      return answer.closed || answer.reason === "unknown-tab" || answer.reason === "not-yours";
    } catch (error) {
      say(`the tab ${tabId} of a past conversation was not closed yet: ${wordsOf(error)}`);
      return false;
    }
  };

  /** A new session is open; the conversation it follows, if the Owner started fresh, has ended with that. */
  const opened = (groupId: string, items: readonly Item[], session: MateSession, more: Partial<MateState> = {}): void => {
    const { session: before, fresh, summary, ended = [] } = states.read(groupId);
    const left = fresh && before?.sessionId !== undefined ? [{ sessionId: before.sessionId, at: now(), tabId: before.tabId, ...(summary !== undefined ? { summary } : {}) }] : [];
    reached(groupId, items, { session, launching: undefined, handed: [...items], fresh: undefined, ended: [...ended, ...left], ...more });
    void putAway(groupId);
  };

  /** Start fresh came to nothing: the conversation there is goes on, and has what waited. */
  const notFresh = (groupId: string, why: string): void => {
    const known = liveOf(groupId);
    edit(groupId, { fresh: undefined, summary: undefined });
    known.notFresh = why;
    known.again = true;
    waits(groupId, undefined);
    changed();
    say(`the first mate of ${groupId} did not start fresh: ${why}`);
  };

  const summaryFile = (groupId: string): string => join(state, "first-mates", groupId, "summary.md");
  const ready = (groupId: string, summary: string | undefined): void => {
    edit(groupId, { fresh: { ready: true }, summary });
    changed();
  };
  const noRest = (groupId: string): void => {
    const known = liveOf(groupId);
    clearTimeout(known.rest);
    delete known.rest;
    delete known.rested;
  };

  /** Claude Code's sessions can be told to fold. With no word from the Agents app the agent is asked in words. */
  const canFold = async (pomade: MateHost, sessionId: string): Promise<boolean> => {
    const answer = (await pomade.apps.call(AGENTS_APP, SESSION, { id: sessionId }).catch(() => undefined)) as { session?: { summary?: { provider?: unknown } } } | undefined;
    return answer?.session?.summary?.provider === "claude-code";
  };

  /** Gets the summary from the conversation the Owner starts fresh from: asks for it once the agent is idle, then looks whether it came. */
  const summarize = async (pomade: MateHost, groupId: string, session: MateSession, tab: AgentTabInfo["state"]): Promise<void> => {
    const known = liveOf(groupId);
    const { fresh } = states.read(groupId);
    // The summary came, or the Owner cleared the conversation, while Pomade was asked for its tabs.
    if (!fresh || fresh.ready) {
      known.again = true;
      return;
    }
    waits(groupId, tab === "needs-you" ? waitFor("needs-you") : waitFor("sending", FRESH_WAITS));
    if (tab !== "idle") return noRest(groupId);
    const asked = fresh.asked?.run === run ? fresh.asked : undefined;
    if (asked?.how === "words") {
      const summary = whenThere(() => readFileSync(summaryFile(groupId), "utf8"))?.trim();
      if (summary) {
        ready(groupId, summary);
        known.again = true;
        return;
      }
    }
    if (asked && !known.rested) {
      known.rest ??= setTimeout(() => {
        known.rested = true;
        void go(groupId);
      }, restMs);
      return;
    }
    noRest(groupId);
    if (asked?.how === "words") return notFresh(groupId, NO_SUMMARY);
    const how = !asked && (await canFold(pomade, session.sessionId ?? "")) ? "fold" : "words";
    if (states.read(groupId).fresh !== fresh) {
      known.again = true;
      return;
    }
    if (how === "words") {
      mkdirSync(dirname(summaryFile(groupId)), { recursive: true });
      rmSync(summaryFile(groupId), { force: true });
    }
    // Noted first: a fold may tell of its summary before Pomade answers.
    edit(groupId, { fresh: { asked: { how, run: run ?? "" } } });
    const refused = await sendTo(pomade, groupId, session, how === "fold" ? FOLD_NOW : askSummary(summaryFile(groupId)));
    if (refused === undefined) {
      known.again = true;
      return;
    }
    const { fresh: now } = states.read(groupId);
    if (now && !now.ready) edit(groupId, { fresh: asked ? { asked } : {} });
    if (asked) known.rested = true;
    waits(groupId, refused);
    later(groupId, retryMs);
  };

  /** Types a text to the session; why it was not typed, or undefined once it is. */
  const sendTo = async (pomade: MateHost, groupId: string, { tabId, sessionId }: MateSession, text: string): Promise<Wait | undefined> => {
    try {
      const sent = await pomade.agentTabs.sendText({ tabId, text, ...(sessionId !== undefined ? { sessionId } : {}) });
      return sent.sent ? undefined : waitFor(sent.reason);
    } catch (error) {
      if (error instanceof HostError && error.code !== "not-ready" && error.code !== "not-found") say(`a text for the first mate of ${groupId} was refused: ${error.code}: ${error.message}`);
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
    opened(groupId, waiting.slice(0, items), { ...runsOn, tabId: tab.tabId, ...(tab.sessionId !== null ? { sessionId: tab.sessionId } : {}), begun: true }, { view: undefined, readAt: undefined });
  };

  const begin = async (pomade: MateHost, groupId: string, name: string): Promise<Wait | undefined> => {
    // The crewmates' settings say which agents and models there are; none of them is on first mates.
    const chosen = await chooseModel({ host: pomade, say, now }, { projectId: WORKSPACE_OWNER_ID, level: DEFAULT_LEVEL });
    if (!chosen.ok) return waitFor("failed", chosen.reason);
    const { agentId, model, effort } = chosen.runsOn;
    const runsOn = { agentId, ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}) };
    const { handed = [], waiting, fresh, session, ended = [] } = states.read(groupId);
    // What the last launch had goes again when that conversation never began. One the Owner starts fresh from stays until the new one is open.
    if (!fresh) edit(groupId, { session: undefined, view: undefined, readAt: undefined, handed: undefined, waiting: [...handed, ...waiting], ...(session?.sessionId !== undefined ? { ended: [...ended, { sessionId: session.sessionId, at: now() }] } : {}) });
    const items = taken(states.read(groupId).waiting);
    const { text, view, at } = await turnOf(groupId, name, items);
    edit(groupId, { launching: { ...runsOn, tabs: (await pomade.agentTabs.list()).map(({ tabId }) => tabId), items: items.length } });
    try {
      const { tabId } = await pomade.agentTabs.launch({ ...place(groupId), ...runsOn, prompt: text });
      opened(groupId, items, { ...runsOn, tabId, begun: true }, { view, readAt: at });
      await nameTab(pomade, tabId, mateTitle(name), say);
      return undefined;
    } catch (error) {
      // Pomade went away while it answered: the tab may be open, which `follow` finds out.
      if (!(error instanceof HostError)) return waitFor("no-pomade");
      edit(groupId, { launching: undefined });
      if (error.code === "invalid-params" && error.message.includes("mode")) return waitFor("failed", `The agent "${agentId}" cannot be a first mate: Full autonomy is off in its profile. (Pomade: ${error.message})`);
      return waitFor("failed", `Pomade did not open its session: ${error.message}`);
    }
  };

  /** Sends what waits for the group's first mate, as far as it may go now. */
  const step = async (groupId: string): Promise<void> => {
    const known = liveOf(groupId);
    const pomade = host();
    if (pomade && run !== undefined && states.read(groupId).launching) adopt(groupId, await pomade.agentTabs.list());
    const { waiting, actedIn, fresh, cutOff } = states.read(groupId);
    const owners = waiting.some(isOwners) || cutOff?.goesOn === true;
    if (!owners && !fresh && !waiting.some(wakes)) return;
    if (!pomade || run === undefined) return waits(groupId, waitFor("no-pomade"));
    if (actedIn !== run) return waits(groupId, waitFor("held"));
    const name = await nameOf(groupId);
    if (name === undefined) return waits(groupId, waitFor("failed", MATE_REFUSALS.noGroup));
    const tabs = await pomade.agentTabs.list();
    let { session } = states.read(groupId);
    const tab = session && tabOfAgent(wanted(session), tabs);
    const isOpen = tab !== undefined && tab.state !== "exited";
    // News alone brings no session back and breaks into no turn: the tab's next change tries it again.
    if (!owners && !fresh && (!isOpen || tab.state !== "idle" || known.gathering !== undefined)) return;
    const items = taken(waiting);

    if (fresh?.ready || !isOpen) {
      known.opening = true;
      changed();
      try {
        const back = fresh?.ready || session?.sessionId === undefined ? "gone" : await bringBack(pomade, groupId, session);
        if (typeof back !== "string") {
          waits(groupId, back);
          return later(groupId, reopenMs);
        }
        if (back === "gone") {
          // The conversation is not to be found: there is no summary to be had of it.
          if (fresh && !fresh.ready) ready(groupId, undefined);
          const wait = await begin(pomade, groupId, name);
          if (wait && fresh && wait.why === "failed") notFresh(groupId, wait.words);
          else if (wait) {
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
    // One that was just opened again takes a text once it is up, which Pomade waits for.
    if (fresh) return summarize(pomade, groupId, session, isOpen ? tab.state : "idle");
    const { folds } = known;
    const { text, view, at } = await turnOf(groupId, name, items);
    const refused = await sendTo(pomade, groupId, session, text);
    if (refused) {
      waits(groupId, refused);
      return later(groupId, retryMs);
    }
    const { session: current = session } = states.read(groupId);
    reached(groupId, items, { session: { ...current, begun: true }, view: known.folds === folds ? view : undefined, readAt: at, summary: undefined });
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
        say(`the first mate of ${groupId} was not given what waits for it: ${wordsOf(error)}`);
        waits(groupId, waitFor("failed"));
        later(groupId, retryMs);
      });
    }
    delete known.going;
  };

  const ownerActed = (groupId: string): void => {
    if (run === undefined) return;
    if (states.read(groupId).actedIn !== run) {
      // One that has no first mate and nothing waiting is kept nothing of.
      if (!states.groups().includes(groupId)) return;
      edit(groupId, { actedIn: run });
    }
    void go(groupId);
  };

  /** Asks for the first mate's last words, more than once: the Agents app reads them from a file that is still being written. */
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
        .catch((error: unknown) => say(`the last words of the first mate of ${groupId} could not be read: ${wordsOf(error)}`))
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
  /** Pomade quit, or did since. A Start fresh on its way goes on by its own rules. */
  const cutShort = (groupId: string): void => {
    edit(groupId, { atWork: undefined, ...(states.read(groupId).fresh ? {} : { cutOff: {} }) });
    changed();
  };

  /** What a change of a tab, or a first look at it, says of a group's session. */
  const seen = (groupId: string, change: Pick<AgentTabChangedPayload, "tab" | "session">): void => {
    const { session, handed, fresh, ended = [] } = states.read(groupId);
    if (!session) return;
    const moved = movedTo(session, change);
    if (moved) {
      // A cleared conversation has read nothing; a fork has read all its parent had.
      const isNew = session.sessionId !== undefined && moved.sessionId !== session.sessionId && change.session?.cause !== "fork";
      if (!isNew && session.sessionId !== undefined && moved.sessionId !== session.sessionId) left(groupId, session.sessionId);
      edit(groupId, { session: isNew ? { ...moved, begun: false } : moved, ...(isNew ? { view: undefined, readAt: undefined } : {}) });
      if (isNew && session.sessionId !== undefined) {
        // The conversation is another one already.
        edit(groupId, { ended: [...ended, { sessionId: session.sessionId, at: now() }], fresh: undefined, summary: undefined, cutOff: undefined });
        void putAway(groupId);
      }
    }
    const { session: current = session } = states.read(groupId);
    if (!tabOfAgent(wanted(current), [change.tab])) return;
    if (handed && change.tab.sessionId !== null) edit(groupId, { handed: undefined, ...(fresh ? {} : { summary: undefined }) });
    noteWork(groupId, change.tab.state);
    const known = liveOf(groupId);
    const before = known.tab;
    known.tab = change.tab.state;
    if (change.tab.state !== "idle") noRest(groupId);
    if (moved || before !== change.tab.state) changed();
    // What it says while it writes a summary is not to the Owner.
    if (change.tab.state === "idle" && before !== "idle" && !states.read(groupId).fresh) readReply(groupId);
    void go(groupId);
  };

  const doingFresh = (groupId: string, held: boolean): Doing["fresh"] => {
    const { fresh } = states.read(groupId);
    return !fresh ? undefined : held ? "held" : fresh.ready ? "opens" : "summary";
  };

  const exchangeOf = (groupId: string): MateLine[] => {
    const { waiting, reply } = states.read(groupId);
    const { wait } = liveOf(groupId);
    const untold = new Set(waiting.flatMap((item) => (item.kind === "message" ? [item.id] : [])));
    const all = messages.all(groupId);
    const shown = all.filter(({ id }, index) => untold.has(id) || index === all.length - 1);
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
      const { waiting, actedIn, cutOff, fresh } = states.read(groupId);
      const held = run !== undefined && actedIn !== run;
      // The Owner's own words, on their way, send it on too.
      const isCut = cutOff !== undefined && !fresh && (held || !waiting.some(isOwners));
      const newsWaits = waiting.some(wakes) && (tab === undefined || tab.state === "exited" || held);
      const { opening = false, notFresh } = liveOf(groupId);
      return { doing: doingWords({ known: session !== undefined, state: tab?.state, opening, cutOff: isCut, newsWaits, fresh: doingFresh(groupId, held), notFresh }), ...(isCut ? { cutOff: true } : {}), ...(tab ? { tabId: tab.tabId } : {}), exchange: exchangeOf(groupId) };
    },
    async send(groupId, given) {
      const text = given.trim();
      const refuse = (reason: string): MateSend => ({ status: "refused", reason });
      if (text.replace(/\p{Cc}/gu, "").trim() === "") return refuse(MATE_REFUSALS.blank);
      if (text.length > MESSAGE_MAX) return refuse(MATE_REFUSALS.tooLong(MESSAGE_MAX));
      if ((await nameOf(groupId)) === undefined) return refuse(MATE_REFUSALS.noGroup);
      delete liveOf(groupId).notFresh;
      const { id } = messages.add(groupId, text, now());
      edit(groupId, { waiting: [...states.read(groupId).waiting, { kind: "message", id, text }] });
      changed();
      ownerActed(groupId);
      return { status: "done" };
    },
    async startFresh(groupId) {
      const refuse = (reason: string): MateSend => ({ status: "refused", reason });
      if ((await nameOf(groupId)) === undefined) return refuse(MATE_REFUSALS.noGroup);
      if (run === undefined || !host()) return refuse(MATE_REFUSALS.noPomade);
      const { session, fresh, handed, launching } = states.read(groupId);
      if (fresh) return refuse(MATE_REFUSALS.freshAlready);
      if (session?.sessionId === undefined || !session.begun || handed || launching) return refuse(MATE_REFUSALS.nothingToFold);
      noRest(groupId);
      delete liveOf(groupId).notFresh;
      edit(groupId, { fresh: {} });
      changed();
      ownerActed(groupId);
      return { status: "done" };
    },
    past: (groupId) => past.list(groupId, states.read(groupId).session?.sessionId),
    async fold(caller, tabs, moment, summary) {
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
      const words = summary?.trim();
      if (words && states.read(groupId).fresh?.asked?.run === run && !states.read(groupId).fresh?.ready) {
        ready(groupId, words);
        void go(groupId);
      }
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
      const { session, ended = [] } = states.read(groupId);
      return [...(session?.sessionId === undefined ? [] : [session.sessionId]), ...ended.map(({ sessionId }) => sessionId)];
    },
    writtenDown: past.sessions,
    groupOf,
    pomadeRuns(startId) {
      run = startId;
      for (const groupId of states.groups()) {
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
        if ((states.read(groupId).ended ?? []).length > 0) void putAway(groupId);
      }
    },
    tabChanged(change) {
      for (const groupId of states.groups()) {
        seen(groupId, change);
        // One that was still at its last turn can be closed now.
        if (change.tab.state === "idle" && states.read(groupId).ended?.some(({ tabId }) => tabId === change.tab.tabId)) void putAway(groupId);
      }
    },
    tabExited({ tabId, sessionId, reason }) {
      for (const groupId of states.groups()) {
        const { session, atWork } = states.read(groupId);
        // Another conversation in its tab is not the first mate.
        if (atWork === undefined || session?.tabId !== tabId || (sessionId !== null && session.sessionId !== undefined && session.sessionId !== sessionId)) continue;
        if (reason === "quit") cutShort(groupId);
        else edit(groupId, { atWork: undefined });
      }
    },
    promptDropped(tabId) {
      for (const groupId of states.groups()) {
        const { session, handed, waiting } = states.read(groupId);
        if (session?.tabId !== tabId || !handed) continue;
        edit(groupId, { session: { ...session, begun: false }, handed: undefined, waiting: [...handed, ...waiting], view: undefined, readAt: undefined });
        void go(groupId);
      }
    },
    stop() {
      stopped = true;
      lasting.stop();
      for (const { gathering, retry, reply, rest, putAway: again } of live.values()) for (const timer of [gathering, retry, reply, rest, again]) clearTimeout(timer);
    },
  };
}
