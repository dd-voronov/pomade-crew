// What the backend answers about cards, a method each of the manifest's `api` (`src/cards/api.ts`): the
// agent's command and Crew's UI call the same ones through Pomade.

import { randomBytes } from "node:crypto";
import { isAbsolute } from "node:path";

import { CARD_STATES, type CardOwner, type CardPlace, cardOwnerSchema, type EmitCardParams } from "pomade-kit/cards";
import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import {
  type AgentReach,
  CARD_METHODS,
  type Caller,
  type CardDelivery,
  type CardList,
  type CardsChanged,
  type EmitAnswer,
  type OpenAgentAnswer,
  type PictureAnswer,
  type ReadAnswer,
} from "../cards/api.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { CARD_CALL } from "../cards/cardCall.ts";
import { keptName, picturesOf } from "./bodyPictures.ts";
import { ownerOfProject, projectOf, writerOf } from "./caller.ts";
import { agentInFile } from "./cardAgents.ts";
import { CARDS_FOLDER, picturePath } from "./cardFiles.ts";
import { cardIdOfPath, ownerOfPath } from "./cardIndex.ts";
import { type CardStore, emitCard, placeOfCard } from "./emitCard.ts";
import { type AgentWay, goToAgent, type KnownAgent, wayToAgent } from "./openAgent.ts";

export type AgentTabsCalls = Pick<HostClient["agentTabs"], "list" | "focus" | "resume">;

export type CardServiceOptions = {
  store: CardStore;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => AgentTabsCalls | undefined;
  /** Where the card's answer is on its way to its agent. */
  deliveryOf: (place: CardPlace) => CardDelivery | null;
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
const answer = (value: CardList | EmitAnswer | ReadAnswer | PictureAnswer | OpenAgentAnswer): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

/** The change of these files, as the event tells it. */
export const changeOf = (paths: readonly string[]): CardsChanged => ({
  cards: paths.map((path) => ({ cardId: cardIdOfPath(path), owner: ownerOfPath(path) })),
});

const PICTURE_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;

/** Who wrote the card, as far as this Mac or the card's file tells. */
export function writerOfCard({ files, agents }: Pick<CardStore, "files" | "agents">, place: CardPlace): KnownAgent | undefined {
  const kept = agents.of(place);
  if (kept) return kept;
  const read = files.read(place);
  return read.status === "ok" ? agentInFile(read.saved) : undefined;
}

export function cardService({ store, workspace, agentTabs, deliveryOf, changed, now = Date.now }: CardServiceOptions): Record<string, Handler> {
  /** The tab as Pomade knows it; undefined for a plain terminal. A failed question fails the call: a card must not get a guessed writer. */
  const tabOf = async ({ tabId }: Caller): Promise<AgentTabInfo | undefined> => (await agentTabs()?.list())?.find((tab) => tab.tabId === tabId);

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

  const placeOf = async (params: Params): Promise<CardPlace | undefined> => placeOfCard(store, neededText(params, "cardId"), await scopeOf(params));

  const wayTo = async (place: CardPlace, pomade: AgentTabsCalls): Promise<AgentWay> =>
    wayToAgent(writerOfCard(store, place), await pomade.list(), { workspace, owner: place.owner });

  /** A card is read whether or not Pomade can say which tabs are open. */
  const reachOf = async (place: CardPlace): Promise<AgentReach> => {
    const pomade = agentTabs();
    const way = pomade && (await wayTo(place, pomade).catch(() => undefined));
    if (!way) return { possible: false, reason: "Pomade cannot say now which tabs are open." };
    return way.to === "nowhere" ? { possible: false, reason: way.reason } : { possible: true };
  };

  return {
    [CARD_METHODS.emit]: async (raw) => {
      const request = paramsOf(raw);
      const caller = callerOf(request) ?? invalid("caller is missing.");
      const bodyFile = textOf(request, "bodyFile");
      const cwd = textOf(request, "cwd");
      if (cwd !== undefined && !isAbsolute(cwd)) invalid("cwd is not an absolute path.");
      const problem = shapeProblem(CARD_CALL.parameters, request.params);
      if (problem) return answer({ status: "invalid", message: `${CARD_CALL.name} refused: ${problem}` });
      if (bodyFile === undefined && (request.params as EmitCardParams).body_file !== undefined) invalid("bodyFile, the text of body_file, is missing.");
      const tab = await tabOf(caller);
      const agent = { tabId: caller.tabId, sessionId: tab?.sessionId ?? null, agentId: tab?.agentId ?? null, cwd: tab?.cwd ?? null };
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
        ...(cwd !== undefined ? { cwd } : {}),
        ...(bodyFile !== undefined ? { bodyFile } : {}),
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
      const place = await placeOf(paramsOf(raw));
      const read = place && store.files.read(place);
      if (!place || !read || read.status === "missing") return answer({ status: "missing" });
      if (read.status === "newer") return answer({ status: "newer", reason: `It is in format ${read.format}, which a newer version of Crew writes.` });
      if (read.status === "broken") return answer({ status: "broken", reason: read.reason });
      const thread = store.files
        .thread(place)
        .flatMap((entry) => (entry.kind === "message" ? [{ number: entry.line, who: entry.message.who, text: entry.message.text, at: entry.message.at }] : []));
      return answer({
        status: "ok",
        saved: read.saved,
        thread,
        agent: store.agents.of(place),
        pictures: picturesOf(read.saved, (name) => `${CARDS_FOLDER}/${picturePath(place, name)}`),
        delivery: deliveryOf(place),
        openAgent: await reachOf(place),
      });
    },

    [CARD_METHODS.picture]: async (raw) => {
      const params = paramsOf(raw);
      const name = keptName(neededText(params, "src"));
      const place = name === undefined ? undefined : await placeOf(params);
      const bytes = place && name !== undefined ? store.files.picture(place, name) : undefined;
      if (!bytes || name === undefined) return answer({ status: "missing" });
      const type = PICTURE_TYPES[name.slice(name.lastIndexOf(".") + 1) as keyof typeof PICTURE_TYPES];
      return answer({ status: "ok", type, base64: bytes.toString("base64") });
    },

    [CARD_METHODS.openAgent]: async (raw) => {
      const place = await placeOf(paramsOf(raw));
      if (!place) return answer({ status: "unavailable", reason: "There is no such card." });
      const pomade = agentTabs();
      if (!pomade) return answer({ status: "unavailable", reason: "Crew is not connected to Pomade." });
      return answer(await goToAgent(await wayTo(place, pomade), pomade));
    },
  };
}
