// A card of the engine's in the shapes Crew's screens read (`src/cards/api.ts`). The engine's own fields are read here
// and nowhere else of the backend; what a screen has no use for is left out.

import { type Card, type CardAnswered, type CardOwner, cardKind, mergeEffectOf, type SavedCard } from "pomade-kit/cards";

import type { CardLane, CardLeftOut, CardLine, CardNews, CardPictureFile, CardRow, CardWebPage, OwnCard, SentFile } from "../../cards/api.ts";
import { htmlTags } from "../../cards/htmlTags.ts";
import { DECLINE_ACTION_ID } from "../../process/ported/shared/cardLeave.ts";
import type { EngineCardTask, EngineClosedCard, EngineCardMerge, WaitingLane } from "../../engine/contract.ts";
import type { RunningGroup } from "./engines.ts";

/** The engine's name of the Group Leader's lane. */
export const GROUP_LEADER = "firstmate";

/** The answer that holds the words of the card's field. */
export const FIELD_ANSWER = "anything_else";
type Answers = NonNullable<CardAnswered["answers"]>;

/** What is read of a card on the engine's stage, beside what the kit's card has too. */
export type EngineCard = Card & {
  author: "crewmate" | "firstmate" | "host";
  offerId?: string;
  lifecycleId?: string;
  awaiting?: string;
  sentBackAt?: number;
  answeredBy?: "firstmate" | "crewmate";
  replies?: false;
  changes?: { at: number; added: number; removed: number; rewritten: boolean; marks: number[] };
  ended?: { by: "crewmate" | "firstmate"; reason?: string; at: number; line: string };
};

/** What is read of a closed one (`inf:cards:past`). */
export type EnginePast = Pick<Card, "title" | "body"> & {
  ending: { how: "chose" | "dismissed" | "author-withdrawal" | "host-withdrawal" | "task-retired" | "duplicate" | "unknown"; at: number; actionId?: string; label?: string; by?: string };
  answers: Answers;
  messages: EngineMessage[];
  /** What went with the press that closed it. */
  carried?: EngineSent;
};
type EngineSent = { sent?: { pictures: { name?: string; bytes: number }[] }; files?: { name: string; bytes: number }[] };
/** `text` is what its reader was given; `words` the Owner's alone, on a line that sent files too. */
export type EngineMessage = EngineSent & { id: number; who: CardLine["who"]; text: string; words?: string; at: number; answers?: Answers };

/** A card with whose it is and what of it waits. */
export type OwnShown = {
  groupId: string;
  row: Extract<CardRow, { status: "ok" }>;
  saved: SavedCard;
  /** Higher stands first. */
  priority: number;
  own: OwnCard;
  /** The Group Leader reads what the Owner writes under it, whoever wrote the card. */
  mateReads: boolean;
  /** On a card with a Merge that waits for the Owner. */
  leftOut: CardLeftOut[];
  /** The Owner's answer has not reached the one who asked. */
  unheard?: true;
  /** For a press on it; undefined once it is closed. */
  offer?: { offerId?: string; lifecycleId?: string; ended: boolean };
};

/** Whether the Owner sees it: every card but one whose author has not finished with it. */
export const isOnStage = ({ awaiting, sentBackAt }: EngineCard): boolean => awaiting === undefined || sentBackAt !== undefined;

/** The number by which the screens tell one version of a card from another. An offer's id is random, so a later one may have a lower number. */
export const revisionOf = (offerId: string | undefined): number => (offerId === undefined ? 1 : Number.parseInt(offerId.replace(/[^\da-f]/gi, "").slice(0, 12) || "0", 16) + 1);

const isLeadersCard = ({ id, author }: Pick<EngineCard, "id" | "author">): boolean => author === "firstmate" || id.startsWith("card-fm-");

/** Whose session the card is about: its task's crewmate, else the Group Leader that wrote it. */
function laneOf(groupId: string, card: EngineCard): CardLane | null {
  if (isLeadersCard(card)) return { groupId, lane: GROUP_LEADER };
  return card.taskId === undefined ? null : { groupId, lane: card.taskId };
}

const canReply = ({ author, replies, answeredBy, taskId }: EngineCard): boolean => replies !== false && (author === "firstmate" || answeredBy === "firstmate" || ((author === "crewmate" || answeredBy === "crewmate") && taskId !== undefined));

/** The writer's name as every card of Crew's gives it. */
function metaOf(card: EngineCard, task: EngineCardTask | undefined): string {
  if (card.author === "host") return task ? `Crew · ${task.key}` : "Crew";
  if (isLeadersCard(card)) return "Group Leader";
  return task ? `${task.key} ${task.title}` : card.meta;
}

/** The card as the kit knows it. The app's Decline is left out: the screen adds it, as to every card. */
function plainCard(card: EngineCard, task: EngineCardTask | undefined): Card {
  const { id, taskId, author, priority, title, body, noteDone, requiredActions, afterMerge, actions, createdAt, pictures, files, width, risk, asked, model, modelEffort } = card;
  return {
    id,
    author,
    priority,
    title,
    meta: metaOf(card, task),
    body,
    status: "ready",
    createdAt,
    actions: actions.filter((action) => action.id !== DECLINE_ACTION_ID),
    ...(taskId === undefined ? {} : { taskId }),
    ...(noteDone ? { noteDone } : {}),
    ...(requiredActions ? { requiredActions } : {}),
    ...(afterMerge ? { afterMerge } : {}),
    ...(pictures ? { pictures } : {}),
    ...(files ? { files } : {}),
    ...(width ? { width } : {}),
    ...(risk ? { risk } : {}),
    ...(asked ? { asked } : {}),
    ...(model ? { model } : {}),
    ...(modelEffort ? { modelEffort } : {}),
  };
}

const sentence = (words: string): string => {
  const text = words.trim();
  return /[.!?…]$/.test(text) ? text : `${text}.`;
};
/** The engine's word for a card that its author ended because of what the Owner wrote. */
const SETTLED = "Settled by your reply:";

function endedWords({ by, reason, line }: NonNullable<EngineCard["ended"]>): string {
  if (line.startsWith(SETTLED)) return `You answered this in words: ${sentence(line.slice(SETTLED.length).replace(/\.? Nothing on it waits on you\.$/, ""))}`;
  const who = by === "firstmate" ? "The Group Leader" : "The crewmate";
  return reason === undefined || reason.trim() === "" ? `${who} withdrew it.` : `${who} withdrew it: ${sentence(reason)}`;
}

/** Why the session of a lane that waits for the Owner has not read their answer. */
function heldWords({ held }: WaitingLane, isMate: boolean): string {
  const who = isMate ? "the Group Leader" : "the crewmate";
  if (held === "paused") return `You paused ${who} before it read it.`;
  if (held === "stopped") return `You stopped ${who} before it read it.`;
  return `Pomade was closed before ${who} read it.`;
}

/** What a merge waits for, by the engine's word. */
function mergeNews({ on, checks }: Extract<EngineCardMerge, { is: "waiting" }>): Extract<CardNews, { is: "waits" }> {
  const waits = (what: Extract<CardNews, { is: "waits" }>["for"], reason: string) => ({ is: "waits", for: what, what: "merge", reason }) as const;
  switch (on) {
    case "checks": {
      const [one] = checks;
      if (one === undefined) return waits("check", "Not all of its checks have passed. It merges by itself once they have.");
      if (checks.length > 1) return waits("check", `${checks.length} checks still run. It merges by itself once they pass.`);
      return waits("check", `The check “${one}” still runs. It merges by itself once that passes.`);
    }
    case undefined:
    case "turn":
    case "queue":
    case "host-queue":
      return waits("turn", "Other work merges first. This one follows by itself.");
    case "open-work":
      return waits("turn", "A task it waits for is still open. It merges by itself once that is done.");
    case "conflict":
    case "repair":
    case "refused":
    case "host-removed":
      return waits("other", "It does not fit main as it is now. The crewmate repairs it, and then it merges by itself.");
    case "evidence":
      return waits("other", "The crewmate changed it after you looked. The change is read first; if it is another work now, you are asked again.");
    case "review":
    case "protected":
      return waits("other", "Its project asks for a review first. It merges by itself once that is given.");
    case "draft":
      return waits("other", "Its pull request is a draft. It merges by itself once it is ready for review.");
    case "sign-in":
      return waits("other", "GitHub does not take the sign-in on this Mac. Sign in there with `gh auth login`; then it merges by itself.");
    case "guidance":
      return waits("other", "You wrote to the crewmate since. It says first whether that changes the work.");
    case "questions":
      return waits("other", "Questions about its task still wait for your answer.");
    default:
      return waits("other", "GitHub gave no clear answer yet. It is asked again by itself.");
  }
}

function openNews({ ended, changes }: EngineCard): CardNews | null {
  if (ended) return { is: "ended", why: endedWords(ended) };
  if (!changes) return null;
  const { at, added, removed, rewritten } = changes;
  return { is: "changed", at, added, removed, rewritten };
}

function closedNews(card: EngineCard, closed: EngineClosedCard, groupId: string, waiting: readonly WaitingLane[]): CardNews | null {
  const lane = laneOf(groupId, card)?.lane;
  const held = waiting.find((each) => each.lane === lane);
  if (closed.unheard && held) return { is: "waits", for: "continue", what: "answer", reason: heldWords(held, lane === GROUP_LEADER) };
  return closed.merge?.is === "waiting" ? mergeNews(closed.merge) : null;
}

const WITHDRAWN: Partial<Record<EnginePast["ending"]["how"], string>> = { "task-retired": "its task was closed", duplicate: "another card asks the same", "host-withdrawal": "nothing on it waited any more" };

/** The end of a closed card as a card's file would have it. */
function endOf({ ending, answers }: EnginePast, card: EngineCard, revision: number, pageReturned = false): { state: "answered"; answered: CardAnswered } | { state: "withdrawn"; withdrawn: { at: number; reason?: string } } {
  const { how, at, actionId, by = "captain" } = ending;
  if (pageReturned) {
    // The Owner did what it asked, though the engine takes it down unanswered. With a kept sign-in two buttons lead there, and which was pressed is not known.
    const [button, another] = card.actions.filter(({ effect }) => effect?.kind === "open" && effect.target === "browser");
    return button && !another ? { state: "answered", answered: { button: { id: button.id, label: button.label }, at, revision } } : { state: "withdrawn", withdrawn: { at, reason: "you gave the page back" } };
  }
  const label = ending.label ?? card.actions.find(({ id }) => id === actionId)?.label;
  if (by === "captain" && (how === "chose" || how === "dismissed")) {
    const words = answers.find(({ name }) => name === FIELD_ANSWER)?.written;
    const given = answers.filter(({ name }) => name !== FIELD_ANSWER);
    return { state: "answered", answered: { button: { id: actionId ?? "close", label: label ?? (how === "chose" ? "Got it" : "Close") }, at, revision, ...(words === undefined ? {} : { words }), ...(given.length > 0 ? { answers: given } : {}) } };
  }
  const reason = how === "chose" && label !== undefined ? `${by === "firstmate" ? "the Group Leader" : "Crew"} chose ${label}` : WITHDRAWN[how];
  return { state: "withdrawn", withdrawn: { at, ...(reason === undefined ? {} : { reason }) } };
}

/** What the engine names the button by which its own cards about an account, or about where projects live, ask for a sign-in. */
const SIGN_IN: readonly string[] = ["sign-in", "sign-in-waiting"];
/** It asked the Owner to sign in, in a crewmate's page or for the crew itself, and was taken back: nothing of it was theirs to answer. */
export const isTakenBackSignIn = ({ attachment, actions }: EngineCard, { pageReturned }: EngineClosedCard, { saved }: OwnShown): boolean =>
  saved.state === "withdrawn" && !pageReturned && ((attachment?.kind === "browser" && attachment.handoff === true) || actions.some(({ id }) => SIGN_IN.includes(id)));

/** The page it has a button for. A request that ended hands nothing over any more. */
function pageOf(groupId: string, { attachment, ended }: EngineCard): CardWebPage | undefined {
  if (!attachment) return undefined;
  const { label } = attachment;
  if (attachment.kind === "page") return { of: "file", label, path: attachment.path };
  const { taskId, session, generation, handoff } = attachment;
  return handoff && ended ? undefined : { of: "task", label, page: { groupId, task: taskId }, handle: { session, generation }, asks: handoff === true };
}

type Of = Pick<RunningGroup, "group" | "engine" | "projectOf" | "leftOut"> & { waiting: readonly WaitingLane[] };

function shown({ group, engine, projectOf, leftOut }: Of, card: EngineCard, revision: number, end: Pick<SavedCard, "state">, news: CardNews | null): OwnShown {
  const task = card.taskId === undefined ? undefined : engine.cards.taskOf(card.taskId);
  // A Group Leader's own card is the group's, whichever task it speaks of.
  const projectId = task?.project === undefined || isLeadersCard(card) ? undefined : projectOf(task.project);
  const owner: CardOwner = projectId === undefined ? { kind: "group", id: group.id } : { kind: "project", id: projectId };
  const plain = plainCard(card, task);
  const changedAt = card.ended?.at ?? card.changes?.at ?? card.createdAt;
  const saved = { format: 1, owner, relatedProjects: [], session: `${group.id}/${laneOf(group.id, card)?.lane ?? "crew"}`, revision, revisedAt: changedAt, card: plain, ...end } as SavedCard;
  const byCrew = card.author === "host";
  const answered = saved.state === "answered" ? saved.answered : undefined;
  const closedAt = answered?.at ?? (saved.state === "withdrawn" ? saved.withdrawn.at : null);
  return {
    groupId: group.id,
    row: {
      path: `engine/${group.id}/${card.id}`,
      cardId: card.id,
      owner,
      status: "ok",
      title: card.title,
      // The engine takes the choices off a card that ended, and only one that asked stays up.
      kind: news?.is === "ended" ? "decision" : cardKind(plain),
      state: saved.state,
      relatedProjects: [],
      taskId: card.taskId ?? null,
      session: saved.session,
      revision,
      createdAt: card.createdAt,
      revisedAt: changedAt,
      closedAt,
      answerButton: answered?.button.id ?? null,
      answerLabel: answered?.button.label ?? null,
      answerWords: answered?.words ?? null,
      own: { order: null, byCrew, news },
    },
    saved,
    priority: card.priority,
    mateReads: isLeadersCard(card) || card.answeredBy === "firstmate",
    leftOut: saved.state === "open" && card.taskId !== undefined && plain.actions.some((action) => mergeEffectOf(action) !== undefined) ? leftOut(card.taskId) : [],
    own: { byCrew, news, lane: laneOf(group.id, card), replies: canReply(card), marks: news?.is === "changed" && !news.rewritten ? (card.changes?.marks ?? []) : [] },
  };
}

/** A card on the engine's stage. */
export function openShown(of: Of, card: EngineCard): OwnShown {
  const { offerId, lifecycleId, ended } = card;
  const page = pageOf(of.group.id, card);
  const open = shown(of, card, revisionOf(offerId), { state: "open" }, openNews(card));
  return { ...open, own: { ...open.own, ...(page ? { page } : {}) }, offer: { ...(offerId === undefined ? {} : { offerId }), ...(lifecycleId === undefined ? {} : { lifecycleId }), ended: ended !== undefined } };
}

/** One that is off it, as the Owner saw it last. */
export function closedShown(of: Of, closed: EngineClosedCard, { card, past }: { card: EngineCard; past: EnginePast }): OwnShown {
  const seen = { ...card, title: past.title, body: past.body };
  const revision = revisionOf(card.offerId);
  const was = shown(of, seen, revision, endOf(past, card, revision, closed.pageReturned), closedNews(card, closed, of.group.id, of.waiting));
  const sent = sentOf(past.carried ?? {});
  return { ...was, own: { ...was.own, ...(sent.length > 0 ? { sent } : {}) }, ...(closed.unheard ? { unheard: true } : {}) };
}

const sentOf = ({ sent, files = [] }: EngineSent): SentFile[] => [...(sent?.pictures ?? []).map(({ name = "picture", bytes }) => ({ name, bytes, picture: true as const })), ...files.map(({ name, bytes }) => ({ name, bytes }))];
const isPick = ({ name, values, written }: Answers[number]): boolean => name !== FIELD_ANSWER && (values.length > 0 || (written ?? "") !== "");

/** A line with neither text nor files is one the Owner's answers to a note's questions went in: nothing was written. */
export const linesOf = (messages: readonly EngineMessage[]): CardLine[] =>
  messages.flatMap(({ id, who, text, words = text, at, answers = [], ...sent }) => {
    const [files, picks] = [sentOf(sent), answers.filter(isPick)];
    return words === "" && files.length === 0 ? [] : [{ number: id, who, text: words, at, ...(files.length > 0 ? { files } : {}), ...(picks.length > 0 ? { picks } : {}) }];
  });

/** The one picture address a body of the engine's has: `<scheme>://images/<task>-<32 hex>.<ending>`. */
const PICTURE = /^[a-z][a-z\d-]*:\/\/images\/(([\w-]{1,64})-[\da-f]{32}\.(?:png|jpg|webp))$/;

/** The file a picture's `src` names: its name, and its place in the engine's data. */
export function pictureFile(src: string): { name: string; path: string } | undefined {
  const [, name, task] = PICTURE.exec(src) ?? [];
  return name === undefined || task === undefined ? undefined : { name, path: `crewmates/${task}/cards/${name}` };
}

/** The pictures of a body, in its order. `data` is the engine's folder from the workspace's. */
export function picturesOf({ body, pictures = [] }: Pick<Card, "body" | "pictures">, data: string): CardPictureFile[] {
  return htmlTags(body).flatMap((tag): CardPictureFile[] => {
    const src = tag.name === "img" && !tag.closes ? (tag.attributes.get("src")?.value ?? "") : "";
    const file = pictureFile(src);
    if (!file) return [];
    const known = pictures.find(({ id }) => file.name.startsWith(`${id}.`));
    return [{ src, path: `${data}/${file.path}`, alt: tag.attributes.get("alt")?.value ?? known?.alt ?? "", width: known?.width ?? 0, height: known?.height ?? 0 }];
  });
}
