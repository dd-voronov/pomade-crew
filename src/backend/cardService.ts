// What the backend answers about cards, a method each of the manifest's `api` (`src/cards/api.ts`): the
// agent's command and Crew's UI call the same ones through Pomade.

import { randomBytes } from "node:crypto";

import { CARD_STATES, type CardOwner, cardOwnerSchema, type EmitCardParams } from "pomade-kit/cards";
import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import { CARD_METHODS, type Caller, type CardList, type CardsChanged, type EmitAnswer, type ReadAnswer } from "../cards/api.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { CARD_CALL } from "../cards/cardCall.ts";
import { ownerOfProject, projectOf, writerOf } from "./caller.ts";
import { cardIdOfPath, ownerOfPath } from "./cardIndex.ts";
import { type CardStore, emitCard, placeOfCard } from "./emitCard.ts";

export type CardServiceOptions = {
  store: CardStore;
  /** Pomade's agent tabs now. */
  agentTabs: () => Promise<AgentTabInfo[]>;
  changed: (change: CardsChanged) => void;
  now?: () => number;
};

type Handler = (params: JsonValue) => Promise<JsonValue>;
type Params = Record<string, unknown>;

const invalid = (message: string): never => {
  throw new HostError("invalid-params", message);
};

function paramsOf(params: JsonValue): Params {
  return typeof params === "object" && params !== null && !Array.isArray(params) ? params : invalid("The parameters are not an object.");
}

function textOf(params: Params, name: string): string | undefined {
  const value = params[name];
  if (value === undefined || typeof value === "string") return value;
  return invalid(`${name} is not text.`);
}

const neededText = (params: Params, name: string): string => textOf(params, name) ?? invalid(`${name} is missing.`);

function callerOf(params: Params): Caller | undefined {
  if (params.caller === undefined) return undefined;
  const caller = paramsOf(params.caller as JsonValue);
  return { tabId: neededText(caller, "tabId"), projectId: neededText(caller, "projectId") };
}

/** The kit's types say `undefined` where JSON has nothing, so an answer crosses as JSON writes it. */
const answer = (value: CardList | EmitAnswer | ReadAnswer): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

/** The change of these files, as the event tells it. */
export const changeOf = (paths: readonly string[]): CardsChanged => ({
  cards: paths.map((path) => ({ cardId: cardIdOfPath(path), owner: ownerOfPath(path) })),
});

export function cardService({ store, agentTabs, changed, now = Date.now }: CardServiceOptions): Record<string, Handler> {
  /** The tab as Pomade knows it; undefined for a plain terminal. A failed question fails the call: a card must not get a guessed writer. */
  const tabOf = async ({ tabId }: Caller): Promise<AgentTabInfo | undefined> => (await agentTabs()).find((tab) => tab.tabId === tabId);

  const ownerFor = (projectId: string): CardOwner => {
    const owner = cardOwnerSchema.safeParse(ownerOfProject(projectId));
    return owner.success ? owner.data : invalid(`"${projectId}" is no project's id.`);
  };

  const scopeOf = async (params: Params): Promise<CardOwner | undefined> => {
    const projectId = textOf(params, "projectId");
    if (projectId !== undefined) return ownerFor(projectId);
    const caller = callerOf(params);
    return caller && ownerFor(projectOf(caller, await tabOf(caller)));
  };

  const queryOf = async (params: Params) => {
    const owner = await scopeOf(params);
    const asked = textOf(params, "state");
    const state = CARD_STATES.find((known) => known === asked) ?? (asked === undefined ? undefined : invalid(`state is one of ${CARD_STATES.join(", ")}.`));
    const { limit } = params;
    if (limit !== undefined && !(Number.isInteger(limit) && (limit as number) > 0)) invalid("limit is not a whole number above 0.");
    return { ...(owner ? { owner } : {}), ...(state ? { state } : {}), ...(limit !== undefined ? { limit: limit as number } : {}) };
  };

  return {
    [CARD_METHODS.emit]: async (raw) => {
      const request = paramsOf(raw);
      const caller = callerOf(request) ?? invalid("caller is missing.");
      const bodyFile = textOf(request, "bodyFile");
      const problem = shapeProblem(CARD_CALL.parameters, request.params);
      if (problem) return answer({ status: "invalid", message: `${CARD_CALL.name} refused: ${problem}` });
      if (bodyFile === undefined && (request.params as EmitCardParams).body_file !== undefined) invalid("bodyFile, the text of body_file, is missing.");
      const tab = await tabOf(caller);
      const agent = { tabId: caller.tabId, sessionId: tab?.sessionId ?? null };
      const writer = writerOf(agent, tab?.title);
      // The text of `body_file` stands for it; its path means nothing here.
      const params = { ...(request.params as EmitCardParams), ...(bodyFile !== undefined ? { body_file: "body_file" } : {}) };
      const settles = (params.actions ?? []).some(({ effect }) => effect?.kind === "merge" || effect?.kind === "settle");
      const made = emitCard(store, {
        params,
        // A merge or a discard acts on a task, and this agent's work is one, under its session's name.
        writer: { ...writer, ...(settles ? { taskId: writer.scope } : {}) },
        owner: ownerFor(projectOf(caller, tab)),
        agent,
        now: now(),
        newId: randomBytes(4).toString("hex"),
        ...(bodyFile !== undefined ? { resolved: { bodyFile } } : {}),
      });
      if (made.status !== "shown") {
        return answer(made.status === "refused" ? made : invalid("A reply alone is the first mate's."));
      }
      const { card, owner, revision } = made.saved;
      changed({ cards: [{ cardId: card.id, owner }] });
      return answer({ status: "shown", cardId: card.id, title: card.title, revision });
    },

    [CARD_METHODS.list]: async (raw) => answer(store.index.list(await queryOf(paramsOf(raw)))),

    [CARD_METHODS.search]: async (raw) => {
      const params = paramsOf(raw);
      return answer(store.index.search(neededText(params, "words"), await queryOf(params)));
    },

    [CARD_METHODS.read]: async (raw) => {
      const params = paramsOf(raw);
      const place = placeOfCard(store, neededText(params, "cardId"), await scopeOf(params));
      const read = place && store.files.read(place);
      if (!place || !read || read.status === "missing") return answer({ status: "missing" });
      if (read.status === "newer") return answer({ status: "newer", reason: `It is in format ${read.format}, which a newer version of Crew writes.` });
      if (read.status === "broken") return answer({ status: "broken", reason: read.reason });
      const thread = store.files
        .thread(place)
        .flatMap((entry) => (entry.kind === "message" ? [{ number: entry.line, who: entry.message.who, text: entry.message.text, at: entry.message.at }] : []));
      return answer({ status: "ok", saved: read.saved, thread, agent: store.agents.of(place) });
    },
  };
}
