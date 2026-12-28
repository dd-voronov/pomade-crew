// The Group Leaders' conversations that ended, until each is put away: its tab closed when it still has one, itself
// written down among the group's past conversations (`conversations.ts`), and its summary added there. A conversation
// ends on Start fresh, when it is cleared in its terminal, and when the crew's way of working is switched. The next one
// begins meanwhile and is told of none of this.
//
// One file in the app's machine-local state holds them, for both ways of working: whichever is on puts away what the
// other left. Every step can be made twice, so a stop at any point is gone on from.
//
// The summary is a run of its own on a copy of the conversation (`summaryRun.ts`), one at a time. An account that is
// signed out or used up is asked again every quarter of an hour and costs no try; a week later, or after three runs
// that came to nothing, the conversation stays without a summary; so does, after its first run, one that Claude Code does
// not fold.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabInfo } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { AGENTS_APP } from "../../tasks/projectRoster.ts";
import { tabOfAgent } from "../cardAgents.ts";
import { AGENT_FOLDER } from "../engine/agentFolder.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { conversations, readTranscript } from "./conversations.ts";
import type { RunSummary, SummaryRun } from "./summaryRun.ts";

/** One with no session known by then is known by its tab. */
export type EndedConversation = { groupId: string; sessionId?: string; tabId?: string; at: number };
type Kept = EndedConversation & {
  /** What it was known by first. */
  id: string;
  /** It is written down as it is for good; a `claude` transcript can be summed up. */
  written?: { transcript: string };
  tries?: number;
  nextAt?: number;
};

export type ShelfHost = Pick<HostClient, "apps"> & { agentTabs: Pick<HostClient["agentTabs"], "list" | "close" | "interrupt"> };

export type ShelfOptions = {
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  host: () => ShelfHost | undefined;
  /** The top-level group's name; undefined when Pomade has no such group. */
  nameOf: (groupId: string) => Promise<string | undefined>;
  /** Makes the summaries; without it there are none. */
  summarize?: RunSummary | undefined;
  /** A list of past conversations is not what it was. */
  changed: () => void;
  /** Nothing of the conversation is kept: nobody had said anything in it. */
  left?: (groupId: string, sessionId: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long after a step that did not work it is tried again. */
  retryMs?: number;
  /** The same for a summary: after a run that came to nothing, and when the account does not serve. */
  againMs?: number;
  servedMs?: number;
};

export type Shelf = {
  /** Takes conversations in, for good once it returns; one it has is not taken twice. */
  put: (ended: readonly EndedConversation[]) => void;
  has: (conversation: { sessionId?: string | undefined; tabId?: string | undefined }) => boolean;
  /** The group whose Group Leader was in this tab. */
  ofTab: (tab: AgentTabInfo) => string | undefined;
  /** The sessions of a group's that are here. */
  sessions: (groupId: string) => string[];
  /** Pomade has the tabs of its last run open again: from now on what is here is put away. */
  ready: () => void;
  /** Goes on with all that is here. */
  go: () => void;
  stop: () => void;
};

export const SHELF_FILE = "ended-conversations.json";
const SESSION = "sessions.get";
const TRIES = 3;
const FOR_MS = 7 * 24 * 60 * 60_000;

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const isSame = (one: { sessionId?: string | undefined; tabId?: string | undefined }, other: { sessionId?: string | undefined; tabId?: string | undefined }): boolean =>
  one.sessionId !== undefined && other.sessionId !== undefined ? one.sessionId === other.sessionId : one.tabId !== undefined && one.tabId === other.tabId;

/** The transcript of a session of the crew's own agent, whose folder Crew knows. */
function ownTranscript(workspace: string, sessionId: string): string | undefined {
  const projects = join(workspace, AGENT_FOLDER, "projects");
  for (const folder of whenThere(() => readdirSync(projects)) ?? []) {
    const file = join(projects, folder, `${sessionId}.jsonl`);
    if (existsSync(file)) return file;
  }
  return undefined;
}

export function shelf({ state, workspace, host, nameOf, summarize, changed, left = () => {}, say, now = Date.now, retryMs = 10_000, againMs = 5 * 60_000, servedMs = 15 * 60_000 }: ShelfOptions): Shelf {
  const file = join(state, SHELF_FILE);
  const past = conversations(workspace);
  let kept: Kept[] = [];
  try {
    const read: unknown = JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "[]");
    if (Array.isArray(read)) kept = read as Kept[];
  } catch (error) {
    say(`the conversations to put away cannot be read: ${wordsOf(error)}`);
  }
  let stopped = false;
  /** For after an await, where the compiler takes an earlier look at `stopped` to hold still. */
  const hasStopped = (): boolean => stopped;
  /** The run under way, as it was before it. */
  let running: Kept | undefined;
  const ending = new AbortController();
  const timers = new Map<"tidy" | "sum", NodeJS.Timeout>();

  const save = (next: Kept[]): void => {
    writeWhole(file, `${JSON.stringify(next)}\n`);
    kept = next;
  };
  /** The fields as they are now; undefined takes it off the shelf. */
  const edit = (each: Kept, fields: { [Key in keyof Kept]?: Kept[Key] | undefined } | undefined): Kept => {
    const next = { ...(kept.find(({ id }) => id === each.id) ?? each), ...fields } as Kept;
    if (!stopped) save(kept.flatMap((other) => (other.id !== each.id ? [other] : fields === undefined ? [] : [next])));
    return next;
  };
  const later = (what: "tidy" | "sum", ms: number, run: () => void): void => {
    clearTimeout(timers.get(what));
    if (!stopped) timers.set(what, setTimeout(run, Math.max(0, ms)));
  };

  /** Ends its turn, if it is on one, and closes its tab; false when that has to be tried again. */
  const close = async (pomade: ShelfHost, tab: AgentTabInfo): Promise<boolean> => {
    if (tab.state === "working" || tab.state === "needs-you") await pomade.agentTabs.interrupt(tab.tabId);
    const answer = await pomade.agentTabs.close(tab.tabId, { endBackgroundWork: true });
    if (!answer.closed && answer.reason !== "unknown-tab" && answer.reason !== "not-yours") say(`the tab of an ended Group Leader is not closed yet: ${answer.reason}`);
    return answer.closed || answer.reason === "unknown-tab" || answer.reason === "not-yours";
  };

  /** Its transcript, and whether that is one of Claude Code's; undefined when there is none. */
  const transcriptOf = async (pomade: ShelfHost, sessionId: string): Promise<{ path: string; isClaude: boolean } | undefined> => {
    const own = ownTranscript(workspace, sessionId);
    if (own !== undefined) return { path: own, isClaude: true };
    const answer = (await pomade.apps.call(AGENTS_APP, SESSION, { id: sessionId }).catch((error: unknown) => {
      if (error instanceof HostError && error.code === "not-found") return undefined;
      throw error;
    })) as { session?: { summary?: { transcript?: unknown; provider?: unknown } } } | undefined;
    const { transcript, provider } = answer?.session?.summary ?? {};
    return typeof transcript === "string" ? { path: transcript, isClaude: provider === "claude-code" } : undefined;
  };

  /** Closes its tab and writes it down. */
  const putAway = async (pomade: ShelfHost, given: Kept, tabs: readonly AgentTabInfo[]): Promise<void> => {
    let each = given;
    if (each.tabId !== undefined) {
      const { tabId, sessionId = null } = each;
      const tab = tabOfAgent({ tabId, sessionId }, tabs);
      // Pomade tells the session of a new agent a moment after it opened.
      if (tab && tab.sessionId !== null) each = edit(each, { sessionId: tab.sessionId });
      if (!tab || (await close(pomade, tab))) each = edit(each, { tabId: undefined });
    }
    const { sessionId, tabId } = each;
    if (sessionId === undefined) {
      if (tabId === undefined) edit(each, undefined);
      return;
    }
    const group = await nameOf(each.groupId);
    if (group === undefined) {
      if (now() - each.at > FOR_MS) return void edit(each, undefined);
      throw new Error("Pomade does not have its group");
    }
    const transcript = await transcriptOf(pomade, sessionId);
    const said = transcript ? await readTranscript(transcript.path) : [];
    if (stopped) return;
    if (said.length > 0) past.keep(each.groupId, { sessionId, group, said, endedAt: each.at });
    // While its tab is there it may say more.
    if (tabId === undefined) {
      if (said.length === 0) left(each.groupId, sessionId);
      const canBeSummed = said.length > 0 && transcript?.isClaude === true && summarize !== undefined && !past.isSummed(each.groupId, sessionId);
      edit(each, canBeSummed ? { written: { transcript: transcript.path } } : undefined);
    }
    changed();
  };

  let tidying: Promise<void> | undefined;
  const tidy = async (): Promise<void> => {
    const pomade = host();
    if (!pomade || stopped) return;
    for (const each of kept.filter(({ written }) => !written)) {
      try {
        await putAway(pomade, each, await pomade.agentTabs.list());
      } catch (error) {
        say(`a conversation of the Group Leader of ${each.groupId} is not put away yet: ${wordsOf(error)}`);
      }
    }
    if (kept.some(({ written }) => !written)) later("tidy", retryMs, go);
    if (!summing) summing = sum().finally(() => (summing = undefined));
  };

  let summing: Promise<void> | undefined;
  const sum = async (): Promise<void> => {
    while (!stopped && summarize) {
      const waiting = kept.filter(({ written }) => written);
      const isSummed = ({ groupId, sessionId = "" }: Kept): boolean => past.isSummed(groupId, sessionId);
      // One that has its summary is done: Crew ended before it could take it off.
      const next = waiting.find((each) => (each.nextAt ?? 0) <= now() || isSummed(each));
      if (!next?.written) {
        if (waiting.length > 0) later("sum", Math.min(...waiting.map(({ nextAt = 0 }) => nextAt)) - now(), go);
        return;
      }
      const { groupId, sessionId = "", tries = 0, written: { transcript } } = next;
      const which = `the conversation ${sessionId} of the Group Leader of ${groupId}`;
      if (isSummed(next)) {
        edit(next, undefined);
        continue;
      }
      if (tries >= TRIES || now() - next.at > FOR_MS) {
        say(`${which} stays without a summary`);
        edit(next, undefined);
        continue;
      }
      // Noted first, so that a run that takes Crew down with it is not begun for ever.
      running = next;
      edit(next, { tries: tries + 1, nextAt: now() + againMs });
      const done = await summarize(transcript, ending.signal).catch((error: unknown): SummaryRun => ({ ok: false, later: false, reason: wordsOf(error) }));
      if (hasStopped()) return;
      running = undefined;
      if (done.ok) {
        past.sum(groupId, sessionId, done.summary);
        say(`${which} was summed up${done.summary.costUsd === null ? "" : ` for $${done.summary.costUsd.toFixed(4)}`}`);
        edit(next, undefined);
        changed();
      } else if (done.never) {
        say(`${which} stays without a summary: ${done.reason}`);
        edit(next, undefined);
      } else {
        say(`${which} was not summed up yet: ${done.reason}`);
        if (done.later) edit(next, { tries, nextAt: now() + servedMs });
      }
    }
  };

  let isReady = false;
  const go = (): void => {
    if (!isReady || stopped || kept.length === 0) return;
    if (tidying) return void tidying.then(() => later("tidy", 0, go));
    tidying = tidy().finally(() => (tidying = undefined));
  };

  return {
    put(ended) {
      const fresh = ended.filter((each) => !kept.some((other) => isSame(other, each)));
      if (fresh.length > 0) save([...kept, ...fresh.map((each) => ({ ...each, id: each.sessionId ?? each.tabId ?? "" }))]);
    },
    has: (conversation) => kept.some((each) => isSame(each, conversation)),
    ofTab: ({ tabId, sessionId }) => kept.find((each) => isSame(each, { tabId, sessionId: sessionId ?? undefined }))?.groupId,
    sessions: (groupId) => kept.flatMap((each) => (each.groupId === groupId && each.sessionId !== undefined ? [each.sessionId] : [])),
    ready() {
      isReady = true;
      go();
    },
    go,
    stop() {
      stopped = true;
      // A run cut short by a stop is no try.
      if (running) save(kept.map((each) => (each.id === running?.id ? running : each)));
      ending.abort();
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}
