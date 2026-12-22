// What the backend answers about cards, a method each of the manifest's `api` (`src/cards/api.ts`): the
// agent's command and Crew's UI call the same ones through Pomade. Other apps may call the reads alone.

import { randomBytes } from "node:crypto";
import { isAbsolute, resolve } from "node:path";

import { CARD_STATES, type CardAnswered, type CardOwner, cardPaths, type CardPlace, cardOwnerSchema, type EmitCardParams, namedCardId, savedCardSchema } from "pomade-kit/cards";
import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import {
  type AgentReach,
  type AnswerAnswer,
  CARD_METHODS,
  type Caller,
  type CardList,
  type CardRow,
  type CardsChanged,
  type EmitAnswer,
  type FileAnswer,
  type OpenAgentAnswer,
  type PictureAnswer,
  type ReadAnswer,
  type ReviewAnswer,
} from "../cards/api.ts";
import { answerText } from "../cards/answerText.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { groupOfScope } from "../cards/ofCrew.ts";
import { CARD_CALL } from "../cards/cardCall.ts";
import { cardTimes, type ReviewSpan } from "../cards/times.ts";
import { asNote, withPullRequestLine } from "../cards/pullRequestLine.ts";
import { proseOfCall } from "../cards/fileNames.ts";
import { deliverableFor } from "../process/ported/core/orchestrator/intentBrief.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { AnswerDelivery } from "./answerDelivery.ts";
import { keptName, picturesOf } from "./bodyPictures.ts";
import { ownerOfProject, projectOf, writerOf } from "./caller.ts";
import { agentInFile } from "./cardAgents.ts";
import { CARDS_FOLDER, picturePath } from "./cardFiles.ts";
import { cardIdOfPath, type CardQuery, ownerOfPath } from "./cardIndex.ts";
import { closedToOthers } from "./closedToOthers.ts";
import { type CardCaller, cardCalls } from "./cardCalls.ts";
import { type CardStore, emitCard, placeOfCard } from "./emitCard.ts";
import type { FileLinks, SearchFrom } from "./fileLinks.ts";
import { mergeAfter, type MergeCards, type Squash } from "./mergeCards.ts";
import { type AgentWay, goToAgent, type KnownAgent, wayToAgent } from "./openAgent.ts";
import type { OwnTask } from "./ownTasks.ts";
import type { FileVersion } from "./privateCopies/privateCopies.ts";
import type { TaskLandings } from "./taskLandings.ts";
import { isOpen } from "./taskWaits.ts";
import type { MateCards } from "./mates/mateCards.ts";
import { asJson, callerOf, invalid, limitOf, neededText, type Params, paramsOf, textOf } from "./params.ts";

export type AgentTabsCalls = Pick<HostClient["agentTabs"], "list" | "focus" | "resume">;

/** What the cards know of tasks: whose crewmate writes, what its merge card offers, and what a press sets going. */
export type CardTasks = {
  /** The task of the crewmate that calls; `broken` when its file cannot be read. */
  ownTask(caller: Caller, tabs: readonly AgentTabInfo[]): OwnTask | { broken: string } | undefined;
  /** The task a key or an id names, those of the project first. */
  named(ref: string, projectId: string): TaskRecord | undefined;
  mergeCards: Pick<MergeCards, "offer" | "shapeRefusal" | "keep">;
  /** The top-level group whose card it is; null for none. */
  groupOf(card: CardRow): string | null;
  landings: Pick<TaskLandings, "kindOf" | "press" | "of" | "leftOut" | "pullRequestOf">;
  /** The cards of the groups' first mates. */
  mates: MateCards;
  /** The Owner did something with the card. */
  ownerActed(place: CardPlace): void;
  /** The Owner's answer is about to go to the crewmate of the task with this id, which may be held: the text to give it first. */
  ownersWords(taskId: string): string | undefined;
};

export type CardServiceOptions = {
  store: CardStore;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => AgentTabsCalls | undefined;
  /** Takes a card's answer to its agent, and knows where it is on its way. */
  delivery: Pick<AnswerDelivery, "deliverAnswer" | "of">;
  tasks: CardTasks;
  /** Finds the files a card names. */
  links: FileLinks;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  now?: () => number;
};

/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];

/** The kit's schema of the answers to a body's questions, as a card file holds them. */
const ANSWERS = savedCardSchema.options[1].shape.answered.shape.answers;

function answersOf({ answers }: Params): CardAnswered["answers"] {
  const read = ANSWERS.safeParse(answers);
  return read.success ? read.data : invalid("answers are not the answers of a card.");
}

function putBackOf({ putBack = [] }: Params): FileVersion[] {
  if (!Array.isArray(putBack)) return invalid("putBack is not a list.");
  return putBack.map((each: JsonValue) => {
    const file = paramsOf(each);
    return { path: neededText(file, "path"), hash: neededText(file, "hash") };
  });
}

const answer = (value: CardList | EmitAnswer | ReadAnswer | AnswerAnswer | PictureAnswer | OpenAgentAnswer | ReviewAnswer | FileAnswer): JsonValue => asJson(value);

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

export function cardService({ store, workspace, agentTabs, delivery, tasks, links, changed, say, now = Date.now }: CardServiceOptions): Record<string, ApiHandler> {
  /** The tab as Pomade knows it; undefined for a plain terminal. A failed question fails the call: a card must not get a guessed writer. */
  const tabsNow = async (): Promise<readonly AgentTabInfo[]> => (await agentTabs()?.list()) ?? [];

  const ownerFor = (projectId: string): CardOwner => {
    const groupId = groupOfScope(projectId);
    const owner = cardOwnerSchema.safeParse(groupId === undefined ? ownerOfProject(projectId) : { kind: "group", id: groupId });
    return owner.success ? owner.data : invalid(`"${projectId}" is no project's id.`);
  };

  /** Whose cards the caller's are: those of its tab's project, or of its group for a first mate. */
  const ownerOfCaller = (caller: Caller, tabs: readonly AgentTabInfo[]): CardOwner => {
    const groupId = tasks.mates.groupOf(caller, tabs);
    return groupId === undefined ? ownerFor(projectOf(caller, tabs.find(({ tabId }) => tabId === caller.tabId))) : { kind: "group", id: groupId };
  };

  const scopeOf = async (params: Params): Promise<CardOwner | undefined> => {
    const projectId = textOf(params, "projectId");
    if (projectId !== undefined) return ownerFor(projectId);
    const caller = callerOf(params);
    return caller && ownerOfCaller(caller, await tabsNow());
  };

  /**
   * The writer an agent's cards name: a crewmate's task, whichever tab or session it is in by now, or else the
   * agent's session.
   */
  const writerFor = (caller: Caller, tabs: readonly AgentTabInfo[]): { writer: CardCaller["writer"]; own?: OwnTask } => {
    const tab = tabs.find(({ tabId }) => tabId === caller.tabId);
    const writer = writerOf({ tabId: caller.tabId, sessionId: tab?.sessionId ?? null }, tab?.title);
    const groupId = tasks.mates.groupOf(caller, tabs);
    if (groupId !== undefined) return { writer: { ...writer, ...tasks.mates.writerOf(groupId) } };
    const own = tasks.ownTask(caller, tabs);
    if (!own || "broken" in own) return { writer };
    const { id, key, title } = own.task;
    return { own, writer: { ...writer, scope: id, taskId: id, meta: `${key} ${title}` } };
  };

  /** A crewmate's names are looked for from its task's project and in its worktree, any other agent's from its tab's project. */
  const searchFrom = (owner: CardOwner, own: OwnTask | undefined, cwd: string | null | undefined): SearchFrom => ({ projectId: own?.task.projectId ?? owner.id, task: own?.task, cwd: cwd ?? undefined });

  const calls = cardCalls({
    store,
    changed: ({ owner, cardId }) => changed({ cards: [{ cardId, owner }] }),
    closed: (place, { card }) => {
      const task = card.taskId === undefined ? undefined : tasks.named(card.taskId, place.owner.id);
      if (task) tasks.mergeCards.keep(taskFolderOf(task), place.cardId, undefined);
    },
    now,
  });
  /** A call an agent makes on a card of its own. Who calls is told by its tab, so without Pomade's tabs it fails. */
  const byAgent =
    (verb: keyof typeof calls): ApiHandler =>
    async (raw) => {
      const request = paramsOf(raw);
      const caller = callerOf(request) ?? invalid("caller is missing.");
      const tabs = await tabsNow();
      const tab = tabs.find(({ tabId }) => tabId === caller.tabId);
      const owner = ownerOfCaller(caller, tabs);
      const { writer, own } = writerFor(caller, tabs);
      const text = (request.params as { text?: unknown } | null | undefined)?.text;
      const found = verb === "reply" && typeof text === "string" ? await links.find({ lines: [text] }, searchFrom(owner, own, tab?.cwd)) : undefined;
      return asJson(calls[verb]({ writer, owner }, request.params, found));
    };

  const queryOf = async (params: Params) => {
    const owner = await scopeOf(params);
    const asked = textOf(params, "state");
    const state = CARD_STATES.find((known) => known === asked) ?? (asked === undefined ? undefined : invalid(`state is one of ${CARD_STATES.join(", ")}.`));
    return { ...(owner ? { owner } : {}), ...(state ? { state } : {}), ...limitOf(params) };
  };

  /** A group's cards when the call names one: those of its tasks and its own, whichever projects they are in. */
  const listed = async (params: Params, find: (query: CardQuery) => CardList): Promise<CardList> => {
    const query = await queryOf(params);
    const groupId = textOf(params, "groupId");
    if (groupId === undefined) return find(query);
    const { state } = query;
    const cards = find(state ? { state } : {}).cards.filter((row) => tasks.groupOf(row) === groupId);
    return { count: cards.length, cards: cards.slice(0, query.limit) };
  };

  const spanOf = (params: Params): ReviewSpan => {
    const [from, to] = ["from", "to"].map((name) => (Number.isInteger(params[name]) ? (params[name] as number) : invalid(`${name} is not a whole number.`))) as [number, number];
    // The frame and the backend read one clock, but it may be set between the two.
    return { from, to: Math.min(to, now()) };
  };

  /** The card a call names: by its whole id, or by the short one its writer gave, which the caller's session completes. */
  const placeOf = async (params: Params): Promise<CardPlace | undefined> => {
    const cardId = neededText(params, "cardId");
    const owner = await scopeOf(params);
    const whole = placeOfCard(store, cardId, owner);
    const caller = whole ? undefined : callerOf(params);
    if (!caller) return whole;
    const own = namedCardId(cardId, writerFor(caller, await tabsNow()).writer);
    return own === undefined ? undefined : placeOfCard(store, own, owner);
  };

  /** Whether the card is a crewmate's: its session is the one its task is worked on in. */
  const isCrewmate = (place: CardPlace, { sessionId }: KnownAgent): boolean => {
    const read = store.files.read(place);
    const taskId = read.status === "ok" ? read.saved.card.taskId : undefined;
    return sessionId !== null && taskId !== undefined && tasks.named(taskId, place.owner.id)?.crewmate?.sessionId === sessionId;
  };
  const wayTo = async (place: CardPlace, pomade: AgentTabsCalls): Promise<AgentWay> => {
    const agent = writerOfCard(store, place);
    return wayToAgent(agent && { ...agent, crewmate: isCrewmate(place, agent) }, await pomade.list(), { workspace, owner: place.owner });
  };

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
      const tabs = await tabsNow();
      const tab = tabs.find(({ tabId }) => tabId === caller.tabId);
      const agent = { tabId: caller.tabId, sessionId: tab?.sessionId ?? null, agentId: tab?.agentId ?? null, cwd: tab?.cwd ?? null };
      const { writer, own } = writerFor(caller, tabs);
      const owner = own ? ownerFor(own.task.projectId) : ownerOfCaller(caller, tabs);
      const { squash, ...given } = request.params as EmitCardParams & { squash?: Squash };
      // The text of `body_file` stands for it; its path means nothing here.
      const params = { ...given, ...(bodyFile !== undefined ? { body_file: "body_file" } : {}) };
      const settles = (params.actions ?? []).some(({ effect }) => effect?.kind === "merge" || effect?.kind === "settle");
      const after = mergeAfter(params.actions ?? []);
      if (squash && (!own || after === undefined)) return answer({ status: "refused", refusal: "Card refused: squash is for a crewmate's merge card. Leave it out here. Nothing was shown." });
      const mateRefusal = owner.kind === "group" ? tasks.mates.refusalOf(owner.id, { ...given, ...(bodyFile !== undefined ? { body: bodyFile } : {}) }) : undefined;
      if (mateRefusal !== undefined) return answer({ status: "refused", refusal: mateRefusal });
      const shape = own && settles ? tasks.mergeCards.shapeRefusal(own.task) : undefined;
      if (shape !== undefined) return answer({ status: "refused", refusal: shape });
      const finding = links.find(proseOfCall(params, bodyFile), searchFrom(owner, own, cwd ?? agent.cwd));
      const offered = own && after !== undefined ? await tasks.mergeCards.offer(own.task, { title: params.title, after, ...(squash ? { squash } : {}) }) : undefined;
      if (offered && !offered.ok) return answer({ status: "refused", refusal: offered.refusal });
      const { pullRequest, maintainer } = offered ?? {};
      const named = (text: string): string => (pullRequest ? withPullRequestLine(text, pullRequest, maintainer) : text);
      const isAnswer = own !== undefined && params.answering === true && (own.task.inFolder === true || deliverableFor(own.task.intent, undefined) === "answer");
      const found = await finding;
      const made = emitCard(store, {
        found,
        // The maintainer merges, so there is nothing to press but Done.
        params: { ...(maintainer === undefined ? params : asNote(params)), ...(params.body !== undefined ? { body: named(params.body) } : {}) },
        // A merge or a discard acts on a task, and the work of an agent with none is one, under its session's name.
        writer: { ...writer, ...(settles && !own ? { taskId: writer.scope } : {}) },
        owner,
        facts: {
          awaitedTask: (ref) => {
            const task = tasks.named(ref, owner.id);
            return task && { id: task.id, key: task.key, closed: !isOpen(task) };
          },
          ...(own
            ? { taskClosed: (id: string) => id === own.task.id && !isOpen(own.task), rigor: own.task.rigor, pullRequest: own.task.delivery === "direct-pr", ownCopy: own.task.worktreeDir !== undefined }
            : {}),
        },
        ...(own && isOpen(own.task) && (isAnswer || (maintainer !== undefined && after === "close")) ? { answers: own.task.key } : {}),
        agent,
        now: now(),
        newId: randomBytes(4).toString("hex"),
        ...(cwd !== undefined ? { cwd } : {}),
        ...(bodyFile !== undefined ? { bodyFile: named(bodyFile) } : {}),
      });
      if (made.status !== "shown") {
        return answer(made.status === "refused" ? made : invalid("A reply alone is the first mate's."));
      }
      const { card, revision } = made.saved;
      if (own) tasks.mergeCards.keep(own.folder, card.id, maintainer === undefined ? offered?.offer : undefined);
      changed({ cards: [{ cardId: card.id, owner: made.saved.owner }] });
      const { head = "", leftOut = [] } = offered?.offer ?? {};
      const files = leftOut.map(({ path, original }) => ({ path, original: resolve(workspace, original) }));
      return answer({
        status: "shown",
        cardId: card.id,
        title: card.title,
        revision,
        pictures: made.pictures,
        ...(files.length > 0 ? { leftOut: { head, files } } : {}),
        ...(pullRequest ? { pullRequest: { ...pullRequest, ...(maintainer !== undefined ? { maintainer } : {}) } } : {}),
        ...(found && found.notThere.length > 0 ? { notThere: found.notThere } : {}),
      });
    },

    [CARD_METHODS.list]: async (raw) => answer(await listed(paramsOf(raw), store.index.list)),

    [CARD_METHODS.search]: async (raw) => {
      const params = paramsOf(raw);
      return answer(await listed(params, (query) => store.index.search(neededText(params, "words"), query)));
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
        links: await links.shown(store.files.links(place)),
        delivery: place.owner.kind === "group" ? tasks.mates.of(place) : delivery.of(place),
        landing: tasks.landings.of(place, read.saved),
        leftOut: tasks.landings.leftOut(place, read.saved),
        pullRequest: tasks.landings.pullRequestOf(read.saved),
        openAgent: await reachOf(place),
        times: cardTimes(read.saved, store.reviews.of(place)),
      });
    },

    [CARD_METHODS.answer]: async (raw) => {
      const params = paramsOf(raw);
      const revision = Number.isInteger(params.revision) ? (params.revision as number) : invalid("revision is not a whole number.");
      const button = neededText(params, "button");
      const words = textOf(params, "words");
      const answers = answersOf(params);
      const putBack = putBackOf(params);
      const place = await placeOf(params);
      if (!place) return answer({ status: "missing" });
      const take = () => {
        const taken = store.files.answer(place, { button, revision, at: now(), ...(words !== undefined ? { words } : {}), ...(answers ? { answers } : {}) });
        if (taken.ok) store.index.follow(cardPaths(place).card);
        return taken;
      };
      const read = store.files.read(place);
      const acts = read.status === "ok" ? tasks.landings.kindOf(read.saved, button) : undefined;
      if (putBack.length > 0 && acts?.kind !== "merge") invalid("putBack goes with the button that merges.");
      const made = acts && read.status === "ok" ? await tasks.landings.press(acts, { place, saved: read.saved, revision, button, putBack }, take) : take();
      if (typeof made === "string") return answer({ status: "refused", reason: made });
      if (!made.ok) return answer(made.problem === "missing" ? { status: "missing" } : { status: "refused", reason: made.message });
      const { saved } = made;
      // The file first, then the agent. A stop between the two leaves an answered card whose agent was not
      // told: the Owner sees their answer, and the agent finds it with `show`. The other order could leave an
      // agent acting on an answer no card holds, while the Owner presses another button on the open card.
      // A press that acts on the task is Crew's to carry out: the crewmate is ended for it, and hears of it only
      // when its task goes on.
      if (saved.state === "answered" && !acts) {
        try {
          const text = answerText(saved, saved.answered);
          const before = saved.card.taskId === undefined ? undefined : tasks.ownersWords(saved.card.taskId);
          if (before !== undefined) delivery.deliverAnswer(place, before);
          if (place.owner.kind === "group") tasks.mates.answer(place, text);
          else delivery.deliverAnswer(place, text);
        } catch (error) {
          say(`the answer to ${place.cardId} is in its file and cannot be sent to the agent: ${String(error)}`);
        }
      }
      tasks.ownerActed(place);
      changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
      return answer({ status: "answered", saved });
    },

    [CARD_METHODS.review]: async (raw) => {
      const params = paramsOf(raw);
      const span = spanOf(params);
      const view = neededText(params, "view");
      const place = await placeOf(params);
      if (!place || store.files.read(place).status !== "ok") return answer({ status: "missing" });
      if (span.to >= span.from) store.reviews.seen(place, view, span, params.over === true);
      return answer({ status: "kept" });
    },

    [CARD_METHODS.close]: byAgent("close"),
    [CARD_METHODS.reply]: byAgent("reply"),
    [CARD_METHODS.reviseAction]: byAgent("reviseAction"),

    [CARD_METHODS.picture]: async (raw) => {
      const params = paramsOf(raw);
      const name = keptName(neededText(params, "src"));
      const place = name === undefined ? undefined : await placeOf(params);
      const bytes = place && name !== undefined ? store.files.picture(place, name) : undefined;
      if (!bytes || name === undefined) return answer({ status: "missing" });
      const type = PICTURE_TYPES[name.slice(name.lastIndexOf(".") + 1) as keyof typeof PICTURE_TYPES];
      return answer({ status: "ok", type, base64: bytes.toString("base64") });
    },

    [CARD_METHODS.file]: async (raw) => {
      const params = paramsOf(raw);
      const [link, at] = ["link", "at"].map((name) => (Number.isInteger(params[name]) ? (params[name] as number) : invalid(`${name} is not a whole number.`))) as [number, number];
      const place = await placeOf(params);
      const read = place && store.files.read(place);
      const file = place && store.files.links(place)[link]?.places[at];
      if (!file || read?.status !== "ok") return answer({ status: "missing" });
      const { taskId } = read.saved.card;
      return answer(await links.fileAt(file, taskId === undefined ? undefined : tasks.named(taskId, place.owner.id)));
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
