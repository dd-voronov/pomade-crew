// Takes an answer's text to the agent that wrote the card. The text is kept in the app's machine-local
// state, `answers/<owner>/<card-id>.json`, before anything is tried, and leaves it once Pomade typed it into
// the agent's session. Until then it is tried again when that agent's tab changes, when Pomade comes back
// and on a timer: no event says that the Owner's own unsent text is gone from the agent's input box.
//
// An answer is sent once. The one exception is a connection that ends while Pomade answers: Crew cannot
// know whether the text was typed, and sends it again, since an answer told twice does less harm than one
// that is lost.

import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { cardPaths, cardPlaceOf, type CardPlace } from "pomade-kit/cards";
import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";
import type { AgentTabInfo } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { CardDelivery, DeliveryWait } from "../cards/api.ts";
import { DELIVERY_WORDS } from "../cards/deliveryWords.ts";
import { tabOfAgent, type WantedAgent } from "./cardAgents.ts";
import { CARD_FILE_END } from "./cardFiles.ts";

export type AnswerDelivery = {
  /**
   * Keeps the text for the agent that wrote this card and sends it as soon as it can. When it returns, the
   * text is on disk. A second text for the card goes after the first. Throws for a text Pomade can never
   * send (`answerTextProblem`).
   */
  deliverAnswer(place: CardPlace, text: string): void;
  /** Whether the card's last answer was delivered, and why not yet; null for a card with none. */
  of(place: CardPlace): CardDelivery | null;
  /** An agent's tab changed: what waits for that agent is tried again. */
  tabChanged(tab: AgentTabInfo): void;
  /** Tries everything that waits. */
  tryAll(): void;
  stop(): void;
};

export type AnswerDeliveryOptions = {
  state: string;
  /** Who wrote the card; undefined when nothing tells. */
  agentOf: (place: CardPlace) => WantedAgent | undefined;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => Pick<HostClient["agentTabs"], "list" | "sendText"> | undefined;
  /** The card's delivery is not what it was. */
  changed: (place: CardPlace) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long after a try the next one is, while something waits. */
  retryMs?: number;
};

/** Why Pomade can never send this text to an agent; undefined when it can. */
export function answerTextProblem(text: string): string | undefined {
  if (text.replace(/\p{Cc}/gu, "").trim() === "") return "The answer's text is blank.";
  if (text.length > AGENT_PROMPT_MAX) return `The answer's text is longer than ${AGENT_PROMPT_MAX} characters.`;
  // An agent runs such a line as a command.
  return text.trimStart().startsWith("/") ? 'The answer\'s text starts with "/".' : undefined;
}

type Kept = { waiting: string[]; deliveredAt: number | null };
type Answer = Kept & { place: CardPlace; why: DeliveryWait };

const RETRY_MS = 10_000;

export function answerDelivery({ state, agentOf, agentTabs, changed, say, now = Date.now, retryMs = RETRY_MS }: AnswerDeliveryOptions): AnswerDelivery {
  const folder = join(state, "answers");
  const keyOf = (place: CardPlace): string => cardPaths(place).files;
  const answers = new Map<string, Answer>();

  const keep = ({ place, waiting, deliveredAt }: Answer): void => {
    const file = join(folder, `${keyOf(place)}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ waiting, deliveredAt } satisfies Kept)}\n`);
    renameSync(`${file}.tmp`, file);
  };

  mkdirSync(folder, { recursive: true });
  for (const path of readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".json"))) {
    const place = cardPlaceOf(`${path.slice(0, -".json".length)}${CARD_FILE_END}`);
    try {
      const { waiting, deliveredAt } = JSON.parse(readFileSync(join(folder, path), "utf8")) as Kept;
      if (place) answers.set(keyOf(place), { place, waiting, deliveredAt, why: "sending" });
    } catch (error) {
      say(`the kept answer ${path} cannot be read: ${String(error)}`);
    }
  }

  /** Sends the first text that waits: undefined when it is sent, else why not. */
  const send = async ({ place, waiting: [text = ""] }: Answer): Promise<DeliveryWait | undefined> => {
    const pomade = agentTabs();
    if (!pomade) return "no-pomade";
    const agent = agentOf(place);
    if (!agent) return "no-agent";
    try {
      const tab = tabOfAgent(agent, await pomade.list());
      if (!tab) return "closed";
      const answer = await pomade.sendText({ tabId: tab.tabId, text, ...(agent.sessionId !== null ? { sessionId: agent.sessionId } : {}) });
      return answer.sent ? undefined : answer.reason;
    } catch (error) {
      if (!(error instanceof HostError)) return "no-pomade";
      if (error.code === "not-ready") return "not-ready";
      if (error.code === "not-found") return "closed";
      say(`the answer to ${place.cardId} was refused: ${error.code}: ${error.message}`);
      return "failed";
    }
  };

  const due = new Set<Answer>();
  let running = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  /** One text at a time, so two tries never send the same one. */
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    clearTimeout(timer);
    // What is added on the way is visited too.
    for (const answer of due) {
      due.delete(answer);
      if (stopped || answer.waiting.length === 0) continue;
      const why = await send(answer);
      if (why === undefined) {
        answer.waiting.shift();
        answer.deliveredAt = now();
        try {
          keep(answer);
        } catch (error) {
          say(`the answer to ${answer.place.cardId} was sent, and that could not be kept: ${String(error)}`);
        }
        say(`the answer to ${answer.place.cardId} was sent`);
        if (answer.waiting.length > 0) due.add(answer);
      }
      const before = answer.why;
      answer.why = why ?? "sending";
      if (why === undefined || why !== before) changed(answer.place);
    }
    running = false;
    if (!stopped && [...answers.values()].some(({ waiting }) => waiting.length > 0)) timer = setTimeout(tryAll, retryMs);
  };

  const tryThese = (these: Iterable<Answer>): void => {
    if (stopped) return;
    for (const answer of these) if (answer.waiting.length > 0) due.add(answer);
    if (due.size > 0) void run();
  };
  const tryAll = (): void => tryThese(answers.values());

  return {
    deliverAnswer(place, text) {
      const problem = answerTextProblem(text);
      if (problem) throw new Error(problem);
      const known = answers.get(keyOf(place));
      const next: Answer = { place, why: known?.why ?? "sending", deliveredAt: known?.deliveredAt ?? null, waiting: [...(known?.waiting ?? []), text] };
      keep(next);
      const answer = known ?? next;
      answer.waiting = next.waiting;
      answers.set(keyOf(place), answer);
      tryThese([answer]);
    },
    of(place) {
      const answer = answers.get(keyOf(place));
      if (!answer) return null;
      if (answer.waiting.length > 0) return { status: "waiting", why: answer.why, reason: DELIVERY_WORDS[answer.why] };
      return answer.deliveredAt === null ? null : { status: "delivered", at: answer.deliveredAt };
    },
    tabChanged(tab) {
      tryThese(
        [...answers.values()].filter(({ place, waiting }) => {
          const agent = waiting.length > 0 ? agentOf(place) : undefined;
          return agent !== undefined && tabOfAgent(agent, [tab]) !== undefined;
        }),
      );
    },
    tryAll,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
