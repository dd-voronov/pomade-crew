// Takes texts to agents: an answer to the agent that wrote a card, a message to a task's crewmate. A text
// is kept in a folder of the app's machine-local state, `<folder>/<key>.json`, before anything is tried, and
// leaves it once Pomade typed it into the agent's session. Until then it is tried again when that agent's tab
// changes, when Pomade comes back and on a timer: no event says that the Owner's own unsent text is gone from
// the agent's input box.
//
// A text is sent once. The one exception is a connection that ends while Pomade answers: Crew cannot know
// whether the text was typed, and sends it again, since a text told twice does less harm than one that is lost.

import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { AGENT_PROMPT_MAX, type AgentTabInfo } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { DeliveryWait } from "../cards/api.ts";
import { tabOfAgent, type WantedAgent } from "./cardAgents.ts";

export type KeptDelivery = { status: "delivered"; at: number } | { status: "waiting"; why: DeliveryWait };

export type KeptTexts = {
  /**
   * Keeps the text for the agent of this key and sends it as soon as it can. When it returns, the text is on
   * disk. A second text for the key goes after the first. Throws for a text Pomade can never send
   * (`agentTextProblem`). `once` names what the text tells of: a key is given one text of a name, however often
   * it is asked, also after a stop.
   */
  deliver(key: string, text: string, once?: string): void;
  /** Resolves when everything the key waits with was sent, or a try said why not. */
  settled(key: string): Promise<void>;
  /** Whether the key's last text was delivered, and why not yet; null for a key with none. */
  of(key: string): KeptDelivery | null;
  /** An agent's tab changed: what waits for that agent is tried again. */
  tabChanged(tab: AgentTabInfo): void;
  /** Tries everything that waits. */
  tryAll(): void;
  /** Forgets everything of the key's, what still waits too: nobody is there to read it. */
  drop(key: string): void;
  stop(): void;
};

/** A text as it is typed; `sent` is told once Pomade typed it. */
export type Carried = { text: string; sent: () => void };

export type KeptTextsOptions = {
  /** Where the texts are kept, absolute; this module's own. */
  folder: string;
  /** What a text is, in the log and in a refusal: "the answer". */
  what: string;
  /** Whose text it is; undefined when nothing tells. */
  agentOf: (key: string) => WantedAgent | undefined;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => Pick<HostClient["agentTabs"], "list" | "sendText"> | undefined;
  /** Whether the key's texts stay here for now; whoever ends that calls `tryAll`. */
  held?: (key: string) => boolean;
  /** What a text of the key's carries beside its own words, asked when it is about to be typed. */
  carry?: (key: string, text: string) => Promise<Carried>;
  /** The key's delivery is not what it was. */
  changed: (key: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long after a try the next one is, while something waits. */
  retryMs?: number;
};

/** Why Pomade can never send this text to an agent; undefined when it can. `what` begins the sentence. */
export function agentTextProblem(text: string, what: string): string | undefined {
  if (text.replace(/\p{Cc}/gu, "").trim() === "") return `${what} is blank.`;
  if (text.length > AGENT_PROMPT_MAX) return `${what} is longer than ${AGENT_PROMPT_MAX} characters.`;
  // An agent runs such a line as a command.
  return text.trimStart().startsWith("/") ? `${what} starts with "/".` : undefined;
}

/** `told` holds the names of the texts that are given once. */
type Kept = { waiting: string[]; deliveredAt: number | null; told?: string[] };
type Entry = Kept & { key: string; why: DeliveryWait; heard: (() => void)[] };

const RETRY_MS = 10_000;
const FILE_END = ".json";

export function keptTexts({ folder, what, agentOf, agentTabs, held = () => false, carry = (_key, text) => Promise.resolve({ text, sent: () => {} }), changed, say, now = Date.now, retryMs = RETRY_MS }: KeptTextsOptions): KeptTexts {
  const entries = new Map<string, Entry>();

  const keep = ({ key, waiting, deliveredAt, told }: Entry): void => {
    const file = join(folder, `${key}${FILE_END}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ waiting, deliveredAt, ...(told ? { told } : {}) } satisfies Kept)}\n`);
    renameSync(`${file}.tmp`, file);
  };

  mkdirSync(folder, { recursive: true });
  for (const path of readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(FILE_END))) {
    const key = path.slice(0, -FILE_END.length);
    try {
      const { waiting, deliveredAt, told } = JSON.parse(readFileSync(join(folder, path), "utf8")) as Kept;
      entries.set(key, { key, waiting, deliveredAt, ...(told ? { told } : {}), why: "sending", heard: [] });
    } catch (error) {
      say(`${what} kept in ${path} cannot be read: ${String(error)}`);
    }
  }

  /** Sends the first text that waits: undefined when it is sent, else why not. */
  const send = async ({ key, waiting: [text = ""] }: Entry): Promise<DeliveryWait | undefined> => {
    if (held(key)) return "held";
    const pomade = agentTabs();
    if (!pomade) return "no-pomade";
    const agent = agentOf(key);
    if (!agent) return "no-agent";
    try {
      const tab = tabOfAgent(agent, await pomade.list());
      if (!tab) return "closed";
      const carried = await carry(key, text);
      // What holds it may have come while the rest was asked for.
      if (held(key)) return "held";
      const answer = await pomade.sendText({ tabId: tab.tabId, text: carried.text, ...(agent.sessionId !== null ? { sessionId: agent.sessionId } : {}) });
      if (!answer.sent) return answer.reason;
      carried.sent();
      return undefined;
    } catch (error) {
      if (!(error instanceof HostError)) return "no-pomade";
      if (error.code === "not-ready") return "not-ready";
      if (error.code === "not-found") return "closed";
      say(`${what} for ${key} was refused: ${error.code}: ${error.message}`);
      return "failed";
    }
  };

  const due = new Set<Entry>();
  let running = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  /** One text at a time, so two tries never send the same one. */
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    clearTimeout(timer);
    // What is added on the way is visited too.
    for (const entry of due) {
      due.delete(entry);
      if (stopped || entry.waiting.length === 0) continue;
      const why = await send(entry);
      // Dropped while it was being sent.
      if (entries.get(entry.key) !== entry) continue;
      if (why === undefined) {
        entry.waiting.shift();
        entry.deliveredAt = now();
        try {
          keep(entry);
        } catch (error) {
          say(`${what} for ${entry.key} was sent, and that could not be kept: ${String(error)}`);
        }
        say(`${what} for ${entry.key} was sent`);
        if (entry.waiting.length > 0) due.add(entry);
      }
      const before = entry.why;
      entry.why = why ?? "sending";
      if (why === undefined || why !== before) changed(entry.key);
      if (why !== undefined || entry.waiting.length === 0) for (const tell of entry.heard.splice(0)) tell();
    }
    running = false;
    if (!stopped && [...entries.values()].some(({ waiting }) => waiting.length > 0)) timer = setTimeout(tryAll, retryMs);
  };

  const tryThese = (these: Iterable<Entry>): void => {
    if (stopped) return;
    for (const entry of these) if (entry.waiting.length > 0) due.add(entry);
    if (due.size > 0) void run();
  };
  const tryAll = (): void => tryThese(entries.values());

  return {
    deliver(key, text, once) {
      const problem = agentTextProblem(text, what);
      if (problem) throw new Error(problem);
      const known = entries.get(key);
      if (once !== undefined && known?.told?.includes(once)) return;
      const told = once === undefined ? known?.told : [...(known?.told ?? []), once];
      const next: Entry = { key, why: known?.why ?? "sending", deliveredAt: known?.deliveredAt ?? null, waiting: [...(known?.waiting ?? []), text], ...(told ? { told } : {}), heard: [] };
      keep(next);
      const entry = known ?? next;
      entry.waiting = next.waiting;
      if (told) entry.told = told;
      entries.set(key, entry);
      tryThese([entry]);
    },
    settled(key) {
      const entry = entries.get(key);
      return entry && entry.waiting.length > 0 ? new Promise((done) => entry.heard.push(done)) : Promise.resolve();
    },
    of(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.waiting.length > 0) return { status: "waiting", why: entry.why };
      return entry.deliveredAt === null ? null : { status: "delivered", at: entry.deliveredAt };
    },
    tabChanged(tab) {
      tryThese(
        [...entries.values()].filter(({ key, waiting }) => {
          const agent = waiting.length > 0 ? agentOf(key) : undefined;
          return agent !== undefined && tabOfAgent(agent, [tab]) !== undefined;
        }),
      );
    },
    tryAll,
    drop(key) {
      const entry = entries.get(key);
      if (!entry) return;
      entry.waiting = [];
      entries.delete(key);
      rmSync(join(folder, `${key}${FILE_END}`), { force: true });
      for (const tell of entry.heard.splice(0)) tell();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
