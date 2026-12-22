// What the backend answers about cards, a method each of the manifest's `api` (`src/cards/api.ts`): the
// agent's command and Crew's UI call the same ones through Pomade. Other apps may call the reads alone.

import { randomBytes } from "node:crypto";
import { isAbsolute } from "node:path";

import { CARD_STATES, type CardAnswered, type CardOwner, cardPaths, type CardPlace, cardOwnerSchema, type EmitCardParams, namedCardId, savedCardSchema } from "pomade-kit/cards";
import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, type HostClient, HostError } from "pomade-kit/sdk";

import {
  type AgentReach,
  type AnswerAnswer,
  CARD_METHODS,
  type Caller,
  type CardList,
  type CardsChanged,
  type EmitAnswer,
  type OpenAgentAnswer,
  type PictureAnswer,
  type ReadAnswer,
} from "../cards/api.ts";
import { answerText } from "../cards/answerText.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { CARD_CALL } from "../cards/cardCall.ts";
import type { AnswerDelivery } from "./answerDelivery.ts";
import { keptName, picturesOf } from "./bodyPictures.ts";
import { ownerOfProject, projectOf, writerOf } from "./caller.ts";
import { agentInFile } from "./cardAgents.ts";
import { CARDS_FOLDER, picturePath } from "./cardFiles.ts";
import { cardIdOfPath, ownerOfPath } from "./cardIndex.ts";
import { closedToOthers } from "./closedToOthers.ts";
import { type CardStore, emitCard, placeOfCard } from "./emitCard.ts";
import { type AgentWay, goToAgent, type KnownAgent, wayToAgent } from "./openAgent.ts";

export type AgentTabsCalls = Pick<HostClient["agentTabs"], "list" | "focus" | "resume">;

export type CardServiceOptions = {
  store: CardStore;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => AgentTabsCalls | undefined;
  /** Takes a card's answer to its agent, and knows where it is on its way. */
  delivery: Pick<AnswerDelivery, "deliverAnswer" | "of">;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  now?: () => number;
};

/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];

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

/** The kit's schema of the answers to a body's questions, as a card file holds them. */
const ANSWERS = savedCardSchema.options[1].shape.answered.shape.answers;

function answersOf({ answers }: Params): CardAnswered["answers"] {
  const read = ANSWERS.safeParse(answers);
  return read.success ? read.data : invalid("answers are not the answers of a card.");
}

/** The kit's types say `undefined` where JSON has nothing, so an answer crosses as JSON writes it. */
const answer = (value: CardList | EmitAnswer | ReadAnswer | AnswerAnswer | PictureAnswer | OpenAgentAnswer): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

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

export function cardService({ store, workspace, agentTabs, delivery, changed, say, now = Date.now }: CardServiceOptions): Record<string, ApiHandler> {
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

  /** The card a call names: by its whole id, or by the short one its writer gave, which the caller's session completes. */
  const placeOf = async (params: Params): Promise<CardPlace | undefined> => {
    const cardId = neededText(params, "cardId");
    const owner = await scopeOf(params);
    const whole = placeOfCard(store, cardId, owner);
    const caller = whole ? undefined : callerOf(params);
    if (!caller) return whole;
    const tab = await tabOf(caller);
    const own = namedCardId(cardId, writerOf({ tabId: caller.tabId, sessionId: tab?.sessionId ?? null }, tab?.title));
    return own === undefined ? undefined : placeOfCard(store, own, owner);
  };

  const wayTo = async (place: CardPlace, pomade: AgentTabsCalls): Promise<AgentWay> =>
    wayToAgent(writerOfCard(store, place), await pomade.list(), { workspace, owner: place.owner });

  /** A card is read whether or not Pomade can say which tabs are open. */
  const reachOf = async (place: CardPlace): Promise<AgentReach> => {
    const pomade = agentTabs();
    const way = pomade && (await wayTo(place, pomade).catch(() => undefined));
    if (!way) return { possible: false, reason: "Pomade cannot say now which tabs are open." };
    return way.to === "nowhere" ? { possible: false, reason: way.reason } : { possible: true };
  };

  const handlers: Record<string, ApiHandler> = {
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
      return answer({ status: "shown", cardId: card.id, title: card.title, revision, pictures: made.pictures });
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
        delivery: delivery.of(place),
        openAgent: await reachOf(place),
      });
    },

    [CARD_METHODS.answer]: async (raw) => {
      const params = paramsOf(raw);
      const revision = Number.isInteger(params.revision) ? (params.revision as number) : invalid("revision is not a whole number.");
      const button = neededText(params, "button");
      const words = textOf(params, "words");
      const answers = answersOf(params);
      const place = await placeOf(params);
      if (!place) return answer({ status: "missing" });
      const made = store.files.answer(place, { button, revision, at: now(), ...(words !== undefined ? { words } : {}), ...(answers ? { answers } : {}) });
      if (!made.ok) return answer(made.problem === "missing" ? { status: "missing" } : { status: "refused", reason: made.message });
      const { saved } = made;
      // The file first, then the agent. A stop between the two leaves an answered card whose agent was not
      // told: the Owner sees their answer, and the agent finds it with `show`. The other order could leave an
      // agent acting on an answer no card holds, while the Owner presses another button on the open card.
      if (saved.state === "answered") {
        try {
          delivery.deliverAnswer(place, answerText(saved, saved.answered));
        } catch (error) {
          say(`the answer to ${place.cardId} is in its file and cannot be sent to the agent: ${String(error)}`);
        }
      }
      store.index.follow(cardPaths(place).card);
      changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
      return answer({ status: "answered", saved });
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
  return closedToOthers(handlers, READS);
}
