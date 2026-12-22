// The first mates of the groups: one session for each top-level group, and everything that goes to it. The Owner's
// first message on the screen starts it; when it has ended, their next message brings it back. Nothing else opens one.
//
// What is for a first mate waits on disk (`mateState.ts`) until Pomade has typed it, and all that waits goes as one
// turn, behind what changed of the facts (`contextView.ts`). The Owner's words go at once, also in the middle of a turn,
// after which the agent reads them. News of the crew wakes a first mate that is idle, a moment after it came, so that
// what comes together is one turn; news that does not wake it goes with the next one there is. In a new run of Pomade
// nothing is sent before the Owner has acted in the group.
//
// Pomade gives no text of a turn, so a first mate's last words are asked of the Agents app once its turn has ended.

import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { AGENT_PROMPT_MAX, type AgentTabChangedPayload, type AgentTabInfo, type AgentTabsLaunchParams } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { Caller, CardDelivery, DeliveryWait } from "../../cards/api.ts";
import type { MateAnswer, MateLine, MateSend } from "../../mates/api.ts";
import { beginLine, mateGuides, mateInstructions, partTexts } from "../../mates/texts.ts";
import { doingWords, MATE_REFUSALS, MATE_WAIT_WORDS } from "../../mates/words.ts";
import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import { DEFAULT_LEVEL } from "../../tasks/models.ts";
import { AGENTS_APP } from "../../tasks/projectRoster.ts";
import { tabOfAgent, type WantedAgent } from "../cardAgents.ts";
import { chooseModel } from "../chooseModel.ts";
import { movedTo } from "../crewmateTabs.ts";
import { documentPathOf } from "../groupDocuments.ts";
import { writeWhole } from "../taskFiles.ts";
import { changesSince, type Sections, type View } from "./contextView.ts";
import { type Item, type MateSession, type MateState, mateStates, ownersMessages, type OwnersMessages } from "./mateState.ts";

/** What of the facts goes with a turn: `saved` when it is not as the conversation read it last, `turn` with this one alone. */
export type MateFacts = { saved: Sections; turn: Record<string, unknown> };

export type MateHost = Pick<HostClient, "state" | "apps"> & { agentTabs: Pick<HostClient["agentTabs"], "list" | "launch" | "resume" | "sendText" | "setTitle"> };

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
  /** An answer on a card of a first mate's is on its way, or there; the id is the card's place. */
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
};

export type Mates = {
  read(groupId: string): Promise<MateAnswer>;
  /** The Owner's message from the screen. */
  send(groupId: string, text: string): Promise<MateSend>;
  /** The Owner's answer on a card of the first mate's; the id is the card's place. */
  answer(groupId: string, id: string, text: string): void;
  answerOf(id: string): CardDelivery | null;
  /** Crew's news for the first mate; `once` names what it tells of, which is then told once. */
  news(groupId: string, text: string, told: { wakes: boolean; once?: string }): void;
  /** The Owner did something in the group: what waits for its first mate may go. */
  ownerActed(groupId: string): void;
  messages: OwnersMessages;
  /** The groups something is kept of. */
  groups(): string[];
  agentOf(groupId: string): WantedAgent | undefined;
  /** The group whose first mate is in the caller's tab, by what Pomade says of the tab. */
  groupOf(caller: Caller, tabs: readonly AgentTabInfo[]): string | undefined;
  /** Crew is connected to this run of Pomade. */
  pomadeRuns(startId: string): void;
  /** Finds the sessions again among Pomade's tabs, and sends what may go. */
  follow(tabs: readonly AgentTabInfo[]): void;
  tabChanged(change: Pick<AgentTabChangedPayload, "tab" | "session">): void;
  /** Pomade did not hand a launch's prompt over. */
  promptDropped(tabId: string): void;
  stop(): void;
};

/** The mode of a first mate: nobody sits at its terminal to answer a permission prompt. */
const MATE_MODE = "full-autonomy";
/** Leaves room in one text of Pomade's for the heads of a turn. */
const MESSAGE_MAX = 12_000;
const LAST_MESSAGE = "sessions.lastMessage";

/** Why what waits has not gone, for the Owner. */
type Wait = { why: DeliveryWait; words: string };
/** What this process knows of a group beside what it keeps. */
type Live = {
  running: boolean;
  again: boolean;
  opening?: boolean;
  wait?: Wait;
  tab?: AgentTabInfo["state"];
  gathering?: NodeJS.Timeout;
  retry?: NodeJS.Timeout;
  reply?: NodeJS.Timeout;
};

const waitFor = (why: DeliveryWait, words = MATE_WAIT_WORDS[why]): Wait => ({ why, words });
const wanted = ({ tabId, sessionId }: MateSession): WantedAgent => ({ tabId, sessionId: sessionId ?? null });
const isOwners = ({ kind }: Item): boolean => kind !== "news";
const wakes = (item: Item): boolean => item.kind === "news" && item.wakes;

export function mates({ state, workspace, host, nameOf, factsOf, changed, answerChanged = () => {}, say, now = Date.now, gatherMs = 3000, retryMs = 10_000, reopenMs = 60_000, replyMs = [0, 1000, 2000, 4000, 8000] }: MatesOptions): Mates {
  const states = mateStates(state, say);
  const messages = ownersMessages(workspace);
  const live = new Map<string, Live>();
  let run: string | undefined;
  let stopped = false;

  const liveOf = (groupId: string): Live => {
    const known = live.get(groupId) ?? { running: false, again: false };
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
    return { groupId, cwd, mode: MATE_MODE, background: true };
  };

  /** The items as one turn of the conversation, behind its facts; `view` is what it has read then. */
  const turnOf = async (groupId: string, name: string, items: readonly Item[]): Promise<{ text: string; view: View; at: number }> => {
    const { session, view: before, readAt } = states.read(groupId);
    const begun = session?.begun === true;
    const at = now();
    const { saved, turn } = await factsOf(groupId, begun ? readAt : undefined);
    const { told, view } = changesSince(begun ? before : undefined, saved);
    const news = items.flatMap((item) => (item.kind === "news" ? [item.text] : []));
    const parts = {
      begin: begun ? "" : beginLine(name, putInstructions()),
      context: partTexts.context({ ...told, ...turn }),
      news: news.length > 0 ? partTexts.news(news) : "",
    };
    const owners = items.flatMap((item) => (item.kind === "message" ? [partTexts.message(item.id, item.text)] : item.kind === "answer" ? [partTexts.answer(item.text)] : []));
    const whole = (): string => [parts.begin, parts.context, parts.news, ...owners].filter((part) => part !== "").join("\n\n");
    for (const head of parts.news.length > parts.context.length ? (["news", "context"] as const) : (["context", "news"] as const)) {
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
    edit(groupId, { waiting: waiting.filter((item) => !items.includes(item)), answered: { ...answered, ...Object.fromEntries(answers.map((id) => [id, now()])) }, ...fields });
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

  /** A launch Pomade was asked for while it went away: its tab, when it came about. */
  const adopt = (groupId: string, tabs: readonly AgentTabInfo[]): void => {
    const { launching, waiting } = states.read(groupId);
    if (!launching) return;
    const { tabs: before, items, ...runsOn } = launching;
    const tab = tabs.find((each) => each.groupId === groupId && !before.includes(each.tabId));
    edit(groupId, { launching: undefined });
    if (!tab) return;
    const handed = waiting.slice(0, items);
    reached(groupId, handed, { session: { ...runsOn, tabId: tab.tabId, ...(tab.sessionId !== null ? { sessionId: tab.sessionId } : {}), begun: true }, handed });
  };

  const begin = async (pomade: MateHost, groupId: string, name: string): Promise<Wait | undefined> => {
    // The crewmates' settings say which agents and models there are; none of them is on first mates.
    const chosen = await chooseModel({ host: pomade, say, now }, { projectId: WORKSPACE_OWNER_ID, level: DEFAULT_LEVEL });
    if (!chosen.ok) return waitFor("failed", chosen.reason);
    const { agentId, model, effort } = chosen.runsOn;
    const runsOn = { agentId, ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}) };
    // What the last launch had goes again when that conversation never began.
    const { handed = [], waiting } = states.read(groupId);
    const items = taken(edit(groupId, { session: undefined, view: undefined, readAt: undefined, handed: undefined, waiting: [...handed, ...waiting] }).waiting);
    const { text, view, at } = await turnOf(groupId, name, items);
    edit(groupId, { launching: { ...runsOn, tabs: (await pomade.agentTabs.list()).map(({ tabId }) => tabId), items: items.length } });
    try {
      const { tabId } = await pomade.agentTabs.launch({ ...place(groupId), ...runsOn, prompt: text });
      reached(groupId, items, { session: { ...runsOn, tabId, begun: true }, launching: undefined, handed: [...items], view, readAt: at });
      await pomade.agentTabs.setTitle(tabId, `First mate · ${name}`.slice(0, 200)).catch((error: unknown) => say(`the tab of the first mate of ${groupId} was not named: ${wordsOf(error)}`));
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
    const { waiting, actedIn } = states.read(groupId);
    const owners = waiting.some(isOwners);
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
    const { text, view, at } = await turnOf(groupId, name, items);
    try {
      const sent = await pomade.agentTabs.sendText({ tabId: session.tabId, text, ...(session.sessionId !== undefined ? { sessionId: session.sessionId } : {}) });
      if (sent.sent) {
        const { session: current = session } = states.read(groupId);
        reached(groupId, items, { session: { ...current, begun: true }, view, readAt: at });
        known.again = true;
        return;
      }
      waits(groupId, waitFor(sent.reason));
    } catch (error) {
      if (error instanceof HostError && error.code !== "not-ready" && error.code !== "not-found") say(`a text for the first mate of ${groupId} was refused: ${error.code}: ${error.message}`);
      waits(groupId, waitFor(!(error instanceof HostError) ? "no-pomade" : error.code === "not-ready" ? "not-ready" : error.code === "not-found" ? "closed" : "failed"));
    }
    later(groupId, retryMs);
  };

  /** One text at a time for a group, so nothing is sent twice. */
  const go = async (groupId: string): Promise<void> => {
    const known = liveOf(groupId);
    known.again = true;
    if (known.running) return;
    known.running = true;
    while (known.again && !stopped) {
      known.again = false;
      await step(groupId).catch((error: unknown) => {
        say(`the first mate of ${groupId} was not given what waits for it: ${wordsOf(error)}`);
        waits(groupId, waitFor("failed"));
        later(groupId, retryMs);
      });
    }
    known.running = false;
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

  /** What a change of a tab, or a first look at it, says of a group's session. */
  const seen = (groupId: string, change: Pick<AgentTabChangedPayload, "tab" | "session">): void => {
    const { session, handed } = states.read(groupId);
    if (!session) return;
    const moved = movedTo(session, change);
    if (moved) {
      // A cleared conversation has read nothing; a fork has read all its parent had.
      const isNew = session.sessionId !== undefined && moved.sessionId !== session.sessionId && change.session?.cause !== "fork";
      edit(groupId, { session: isNew ? { ...moved, begun: false } : moved, ...(isNew ? { view: undefined, readAt: undefined } : {}) });
    }
    const { session: current = session } = states.read(groupId);
    if (!tabOfAgent(wanted(current), [change.tab])) return;
    if (handed && change.tab.sessionId !== null) edit(groupId, { handed: undefined });
    const known = liveOf(groupId);
    const before = known.tab;
    known.tab = change.tab.state;
    if (moved || before !== change.tab.state) changed();
    if (change.tab.state === "idle" && before !== "idle") readReply(groupId);
    void go(groupId);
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

  return {
    messages,
    groups: states.groups,
    async read(groupId) {
      const { session } = states.read(groupId);
      const tabs = session && (await host()?.agentTabs.list().catch(() => undefined));
      const tab = session && tabs && tabOfAgent(wanted(session), tabs);
      const { waiting, actedIn } = states.read(groupId);
      const newsWaits = waiting.some(wakes) && (tab === undefined || tab.state === "exited" || (run !== undefined && actedIn !== run));
      return { doing: doingWords({ known: session !== undefined, state: tab?.state, opening: liveOf(groupId).opening === true, newsWaits }), ...(tab ? { tabId: tab.tabId } : {}), exchange: exchangeOf(groupId) };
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
    answer(groupId, id, text) {
      edit(groupId, { waiting: [...states.read(groupId).waiting, { kind: "answer", id, text }] });
      ownerActed(groupId);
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
    ownerActed,
    agentOf(groupId) {
      const { session } = states.read(groupId);
      return session && wanted(session);
    },
    groupOf({ tabId }, tabs) {
      const tab = tabs.find((each) => each.tabId === tabId);
      if (!tab) return undefined;
      return states.groups().find((groupId) => {
        const { session } = states.read(groupId);
        return session !== undefined && tabOfAgent(wanted(session), [tab]) !== undefined;
      });
    },
    pomadeRuns(startId) {
      run = startId;
    },
    follow(tabs) {
      for (const groupId of states.groups()) {
        for (const tab of tabs) seen(groupId, { tab });
        void go(groupId);
      }
    },
    tabChanged(change) {
      for (const groupId of states.groups()) seen(groupId, change);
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
      for (const { gathering, retry, reply } of live.values()) for (const timer of [gathering, retry, reply]) clearTimeout(timer);
    },
  };
}
