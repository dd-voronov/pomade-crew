// What the backend answers about cards, a method each of the manifest's `api` (`src/cards/api.ts`): the
// agent's command and Crew's UI call the same ones through Pomade. Other apps may call the reads alone.

import { randomBytes } from "node:crypto";
import { isAbsolute, resolve } from "node:path";

import { CARD_STATES, type CardAnswered, type CardOwner, cardPaths, type CardPlace, cardOwnerSchema, type CardWriter, type EmitCardParams, namedCardId, type SavedCard, savedCardSchema } from "pomade-kit/cards";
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
  type CommentAnswer,
  type EmitAnswer,
  type FileAnswer,
  type OpenAgentAnswer,
  type PictureAnswer,
  type ReadAnswer,
  type ReviewAnswer,
} from "../cards/api.ts";
import { answerText } from "../cards/answerText.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { commentText, withNotes } from "../cards/commentText.ts";
import { groupOfScope } from "../cards/ofCrew.ts";
import { CARD_CALL } from "../cards/cardCall.ts";
import { type CardNote, COMMENT_MAX, NOTES_MAX, notesText, readNote } from "../cards/notes.ts";
import { cardTimes, type ReviewSpan } from "../cards/times.ts";
import { asNote, withPullRequestLine } from "../cards/pullRequestLine.ts";
import { proseOfCall } from "../cards/fileNames.ts";
import { deliverableFor } from "../process/ported/core/orchestrator/intentBrief.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { AnswerDelivery } from "./answerDelivery.ts";
import { keptName, picturesOf } from "./bodyPictures.ts";
import type { BringBack } from "./bringBack.ts";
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
  /** The cards of the groups' leaders. */
  mates: MateCards;
  /** The cards Crew writes itself, a kind each: for a new project, and for what a task may spend. */
  crewsOwn: readonly CrewsOwnCards[];
  /** The Owner did something with the card. */
  ownerActed(place: CardPlace): void;
  /** Opens the ended session of a crewmate at work again. */
  bringBack: BringBack;
  /** The Owner's answer is about to go to the crewmate of the task with this id, which may be held: the text to give it first. */
  ownersWords(taskId: string): string | undefined;
};

/** Cards of Crew's own words, with buttons that no agent's card may have. */
export type CrewsOwnCards = {
  /** The button is one of theirs, on whosever card it is. */
  isPress(button: string): boolean;
  /** Has the card take the press, and does what it says. A `string` says why nothing happens, for the Owner. */
  press<Taken extends { ok: boolean }>(press: { place: CardPlace; saved: SavedCard; revision: number; button: string }, take: () => Taken): Taken | string;
  /** Why an agent's card may not go up. */
  emitRefusal(writer: CardWriter, card: { id?: string | undefined; actions?: readonly { id: string }[] | undefined }): string | undefined;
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

/** The same words again within this time are one send. */
const SENT_AGAIN_MS = 60_000;

/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];

/** The kit's schema of the answers to a body's questions, as a card file holds them. */
const ANSWERS = savedCardSchema.options[1].shape.answered.shape.answers;

export function answersOf({ answers }: Params): CardAnswered["answers"] {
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

export function notesOf({ notes = [] }: Params): CardNote[] {
  if (!Array.isArray(notes) || notes.length > NOTES_MAX) return invalid(`notes is not a list of at most ${NOTES_MAX}.`);
  return notes.map((each) => readNote(each) ?? invalid("notes has one that is not a note on a card."));
}

export const revisionOf = ({ revision }: Params): number => (Number.isInteger(revision) ? (revision as number) : invalid("revision is not a whole number."));

const answer = (value: CardList | EmitAnswer | ReadAnswer | AnswerAnswer | CommentAnswer | PictureAnswer | OpenAgentAnswer | ReviewAnswer | FileAnswer): JsonValue => asJson(value);

/** The change of these files, as the event tells it. */
export const changeOf = (paths: readonly string[]): CardsChanged => ({
  cards: paths.map((path) => ({ cardId: cardIdOfPath(path), owner: ownerOfPath(path) })),
});

const PICTURE_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;

/**
 * Who the card's words are for, as far as this Mac or the card's file tells: on a card of a task, its crewmate, in
 * whichever session that is by now; on any other, the session that wrote it.
 */
export function writerOfCard({ files, agents }: Pick<CardStore, "files" | "agents">, taskOf: (id: string, projectId: string) => TaskRecord | undefined, place: CardPlace): KnownAgent | undefined {
  const kept = agents.of(place);
  const read = files.read(place);
  if (read.status !== "ok") return kept ?? undefined;
  const { taskId } = read.saved.card;
  const task = taskId === undefined ? undefined : taskOf(taskId, place.owner.id);
  if (!task?.crewmate) return kept ?? agentInFile(read.saved);
  const { tabId, sessionId = null, agentId } = task.crewmate;
  // The record travels with the workspace: only the Mac the card was written on can resume the session.
  return { tabId, sessionId, agentId: kept && agentId, cwd: kept?.cwd ?? null, task };
}

export function cardService({ store, workspace, agentTabs, delivery, tasks, links, changed, say, now = Date.now }: CardServiceOptions): Record<string, ApiHandler> {
  /** The tab as Pomade knows it; undefined for a plain terminal. A failed question fails the call: a card must not get a guessed writer. */
  const tabsNow = async (): Promise<readonly AgentTabInfo[]> => (await agentTabs()?.list()) ?? [];

  const ownerFor = (projectId: string): CardOwner => {
    const groupId = groupOfScope(projectId);
    const owner = cardOwnerSchema.safeParse(groupId === undefined ? ownerOfProject(projectId) : { kind: "group", id: groupId });
    return owner.success ? owner.data : invalid(`"${projectId}" is no project's id.`);
  };

  /** Whose cards the caller's are: those of its tab's project, or of its group for a Group Leader. */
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

  /** A crewmate's names are looked for from its task's project and in its worktree, a Group Leader's from its group, any other agent's from its tab's project. */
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

  const wayTo = async (place: CardPlace, pomade: AgentTabsCalls): Promise<AgentWay> => wayToAgent(writerOfCard(store, tasks.named, place), await pomade.list(), { workspace, owner: place.owner });

  /** A card is read whether or not Pomade can say which tabs are open. */
  const agentNow = async (place: CardPlace): Promise<{ openAgent: AgentReach; agentWorks: boolean }> => {
    const pomade = agentTabs();
    const way = pomade && (await wayTo(place, pomade).catch(() => undefined));
    if (!way) return { openAgent: { possible: false, reason: "Pomade cannot say now which tabs are open." }, agentWorks: false };
    return { openAgent: way.to === "nowhere" ? { possible: false, reason: way.reason } : { possible: true }, agentWorks: way.to === "tab" && way.works };
  };

  /** Hands the Owner's words over for the agent that wrote the card: a Group Leader takes them with its turn, and a crewmate that is held is sent on with them. */
  const toAgent = (place: CardPlace, { card }: SavedCard, what: string, text: () => string): void => {
    try {
      const made = text();
      if (place.owner.kind === "group") return tasks.mates.answer(place, made);
      const before = card.taskId === undefined ? undefined : tasks.ownersWords(card.taskId);
      if (before !== undefined) delivery.deliverAnswer(place, before);
      delivery.deliverAnswer(place, made);
    } catch (error) {
      say(`the ${what} ${place.cardId} is in its file and cannot be sent to the agent: ${String(error)}`);
    }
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
      const notTheirs = tasks.crewsOwn.flatMap((each) => each.emitRefusal(writer, given) ?? []).at(0);
      if (notTheirs !== undefined) return answer({ status: "refused", refusal: notTheirs });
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
      const text = params.body ?? bodyFile;
      const revised = owner.kind === "group" ? namedCardId(params.id, writer) : undefined;
      const place = revised === undefined ? undefined : placeOfCard(store, revised, owner);
      const before = place && store.files.read(place);
      const withList =
        owner.kind === "group" && text !== undefined
          ? tasks.mates.withMerges(owner.id, text, { isNote: (params.actions ?? []).length === 0, before: before?.status === "ok" ? before.saved.card.body : undefined })
          : undefined;
      const named = (own: string): string => (pullRequest ? withPullRequestLine(own, pullRequest, maintainer) : (withList?.body ?? own));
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
      withList?.listed();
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
        ...(await agentNow(place)),
        times: cardTimes(read.saved, store.reviews.of(place)),
      });
    },

    [CARD_METHODS.answer]: async (raw) => {
      const params = paramsOf(raw);
      const revision = revisionOf(params);
      const button = neededText(params, "button");
      const words = textOf(params, "words");
      const answers = answersOf(params);
      const putBack = putBackOf(params);
      const notes = notesOf(params);
      const place = await placeOf(params);
      if (!place) return answer({ status: "missing" });
      const take = () => {
        const at = now();
        const taken = store.files.answer(place, { button, revision, at, ...(words !== undefined ? { words } : {}), ...(answers ? { answers } : {}) });
        if (!taken.ok) return taken;
        // At the answer's own time, by which a landing finds the line again.
        if (notes.length > 0) store.files.addMessage(place, { who: "captain", text: notesText("", notes), at });
        store.index.follow(cardPaths(place).card);
        return taken;
      };
      const read = store.files.read(place);
      const acts = read.status === "ok" ? tasks.landings.kindOf(read.saved, button) : undefined;
      const crews = read.status === "ok" ? tasks.crewsOwn.find((each) => each.isPress(button)) : undefined;
      if (putBack.length > 0 && acts?.kind !== "merge") invalid("putBack goes with the button that merges.");
      const made = crews && read.status === "ok" ? crews.press({ place, saved: read.saved, revision, button }, take) : acts && read.status === "ok" ? await tasks.landings.press(acts, { place, saved: read.saved, revision, button, putBack }, take) : take();
      if (typeof made === "string") return answer({ status: "refused", reason: made });
      if (!made.ok) return answer(made.problem === "missing" ? { status: "missing" } : { status: "refused", reason: made.message });
      const { saved } = made;
      // The file first, then the agent. A stop between the two leaves an answered card whose agent was not
      // told: the Owner sees their answer, and the agent finds it with `show`. The other order could leave an
      // agent acting on an answer no card holds, while the Owner presses another button on the open card.
      // A press that acts on the task is Crew's to carry out: the crewmate is ended for it, and hears of it only
      // when its task goes on. A new project is Crew's to create too, and its Group Leader hears what came of it; so is a
      // choice on what a task may spend, with which the crewmate goes on or rests.
      if (saved.state === "answered" && !acts && !crews) {
        const { answered } = saved;
        toAgent(place, saved, "answer to", () => withNotes(place.cardId, notes, (max) => answerText(saved, answered, max)));
      }
      tasks.ownerActed(place);
      changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
      return answer({ status: "answered", saved });
    },

    [CARD_METHODS.comment]: async (raw) => {
      const params = paramsOf(raw);
      const revision = revisionOf(params);
      const words = (textOf(params, "words") ?? "").trim();
      const notes = notesOf(params);
      if (words.length > COMMENT_MAX) invalid(`words are over ${COMMENT_MAX} characters.`);
      if (words === "" && notes.length === 0) invalid("There is nothing to send.");
      const place = await placeOf(params);
      const read = place && store.files.read(place);
      if (!place || !read || read.status === "missing") return answer({ status: "missing" });
      if (read.status !== "ok") return answer({ status: "refused", reason: "Crew cannot read the card's file." });
      const { saved } = read;
      if (saved.state !== "open") return answer({ status: "refused", reason: saved.state === "answered" ? "The card is already answered." : "The card was withdrawn." });
      const text = notesText(words, notes);
      const last = store.files.thread(place).at(-1);
      // The same again at once is a send whose answer was lost: the agent has it already.
      if (last?.kind === "message" && last.message.who === "captain" && last.message.text === text && now() - last.message.at < SENT_AGAIN_MS) return answer({ status: "sent", number: last.line });
      // The thread first, then the agent, as an answer goes.
      const added = store.files.addMessage(place, { who: "captain", text, at: now() });
      if (!added.ok) return answer({ status: "refused", reason: added.message });
      toAgent(place, saved, "words under", () => commentText({ cardId: place.cardId, number: added.number, revision, current: saved.revision, words, notes }));
      tasks.ownerActed(place);
      changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
      return answer({ status: "sent", number: added.number });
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

    // Only a card of the crew's own sessions has such a button.
    [CARD_METHODS.openPage]: () => Promise.resolve(answer({ status: "missing" })),
    // An agent in a terminal is sent words alone.
    [CARD_METHODS.sent]: () => Promise.resolve(answer({ status: "missing" })),

    [CARD_METHODS.openAgent]: async (raw) => {
      const place = await placeOf(paramsOf(raw));
      if (!place) return answer({ status: "unavailable", reason: "There is no such card." });
      const pomade = agentTabs();
      if (!pomade) return answer({ status: "unavailable", reason: "Crew is not connected to Pomade." });
      return answer(await goToAgent(await wayTo(place, pomade), pomade, tasks.bringBack));
    },
  };
  return closedToOthers(handlers, READS);
}
