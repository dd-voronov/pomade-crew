// A crewmate's merge card and the version of its branch the card shows. The version is fixed when the card goes
// up and kept on the task's record (`offers`); its Merge lands that version and no other. When the branch moves
// on, or the worktree has changes that are not committed, the card says so and has no Merge
// (`src/cards/heldMerge.ts`), and the crewmate is told once. When the branch is what the card shows again, Merge
// is back.

import { join } from "node:path";

import { type CardPlace, cardPaths, mergeEffectOf } from "pomade-kit/cards";

import type { CardsChanged, PullRequestName } from "../cards/api.ts";
import { withMergeBack, withMergeHeld } from "../cards/heldMerge.ts";
import { withAppToolWords } from "../process/ported/core/axi/appToolWords.ts";
import { PORTED_WORDS as EMIT } from "../process/ported/core/orchestrator/crewmateCards.ts";
import { deliverableFor } from "../process/ported/core/orchestrator/intentBrief.ts";
import { PORTED_WORDS as GRAPH } from "../process/ported/core/tasks/taskGraph.ts";
import { folderTexts } from "../tasks/folderTexts.ts";
import { behindText } from "../tasks/landingTexts.ts";
import { type LeftOut, type MergeOffer, TASK_FILE, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import type { CardStore } from "./emitCard.ts";
import type { Git } from "./git.ts";
import type { KeptTexts } from "./keptTexts.ts";
import { isCrewCommit } from "./privateCopies/crewCommit.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import type { PullRequests } from "./pullRequests.ts";
import { openWaits } from "./taskWaits.ts";

/** Where a task's branch is; the folders are absolute. */
export type BranchPlace = { repo: string; worktree: string; branch: string };

export function branchOf(workspace: string, { repoDir, worktreeDir, branch }: TaskRecord): BranchPlace | undefined {
  if (repoDir === undefined || worktreeDir === undefined || branch === undefined) return undefined;
  return { repo: join(workspace, repoDir), worktree: join(workspace, worktreeDir), branch };
}

/**
 * A step of its own before a merge card goes up and its version is fixed. It may add one commit of Crew's on top
 * of `head` and names the branch's new head, with the files it kept out and the commit it looked at; or it
 * refuses the card with a reason, for the agent.
 */
export type BeforeMergeCard = (at: BranchPlace & { task: TaskRecord; head: string }) => Promise<{ ok: true; head: string; lookedAt?: string; leftOut?: LeftOut[] } | { ok: false; reason: string }>;

/** Takes the branch as it is. */
export const branchAsItIs: BeforeMergeCard = ({ head }) => Promise.resolve({ ok: true, head });

/** The message the merge lands with, as the crewmate gave it. */
export type Squash = { subject: string; body?: string };

export type Behind = NonNullable<MergeOffer["held"]>;

/** What a card offers, and its pull request where the work lands through one; `maintainer` is the repository whose maintainer merges it, since the account may not. */
export type Offered = { ok: true; offer: Omit<MergeOffer, "cardId">; pullRequest?: PullRequestName; maintainer?: string };

export type MergeCards = {
  /** Fixes what a merge card that is about to go up offers, or says why there can be none. */
  offer(task: TaskRecord, asked: { title: string; after: MergeOffer["after"]; squash?: Squash }): Promise<Offered | { ok: false; refusal: string }>;
  /** Whether a card of the task is being made ready: no press of the task's cards is taken meanwhile. */
  isOffering(folder: string): boolean;
  /** Why a card of this task can neither merge nor drop its branch; undefined when it can. */
  shapeRefusal(task: TaskRecord): string | undefined;
  /** Keeps what a card offers, now that it is up; without an offer, what it offered before is forgotten. */
  keep(folder: string, cardId: string, offer: Omit<MergeOffer, "cardId"> | undefined): void;
  /** Whether the branch is no longer what the card shows. */
  behind(task: TaskRecord, offer: Pick<MergeOffer, "head">): Promise<Behind | undefined>;
  /** Takes a card's Merge off, says so on it, and tells the crewmate. */
  hold(folder: string, cardId: string, behind: Behind): void;
  /** Looks at each merge card of a task: holds its Merge, or gives it back. */
  follow(folder: string): Promise<void>;
};

export type MergeCardsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  store: Pick<CardStore, "files" | "index">;
  workspace: string;
  git: Pick<Git, "version" | "uncommitted" | "ahead" | "messages" | "parents">;
  /** Whether a landing of the task is on its way: its card is not touched meanwhile. */
  isLanding: (folder: string) => boolean;
  messages: Pick<KeptTexts, "deliver">;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  beforeMergeCard?: BeforeMergeCard;
  /** For the tasks that are delivered as pull requests; without it they get no merge card. */
  pullRequests?: Pick<PullRequests, "publish">;
  now?: () => number;
};

const refused = (words: string): { ok: false; refusal: string } => ({ ok: false, refusal: `Card refused: ${words} Nothing was shown.` });
const short = (commit: string): string => commit.slice(0, 7);

/** The landing's message when the crewmate gives none: its one commit's, else the card's title over its commits' subjects. */
export function messageOf(title: string, messages: readonly string[]): { subject: string; body: string } {
  const [only = ""] = messages;
  const [subject = "", ...rest] = only.split("\n");
  if (messages.length === 1 && subject !== "") return { subject, body: rest.join("\n").trim() };
  return { subject: title.trim(), body: messages.map((message) => `- ${message.split("\n")[0] ?? ""}`).join("\n") };
}

export function mergeCards({ files, index, store, workspace, git, isLanding, messages, changed, say, beforeMergeCard = branchAsItIs, pullRequests, now = Date.now }: MergeCardsOptions): MergeCards {
  const taskIn = (folder: string): TaskRecord | undefined => {
    const read = files.read(folder);
    return read.status === "ok" ? read.task : undefined;
  };
  const put = (task: TaskRecord): void => {
    files.put({ ...task, updatedAt: now() });
    index.follow(`${taskFolderOf(task)}/${TASK_FILE}`);
  };
  const putOffers = (task: TaskRecord, offers: MergeOffer[]): void => {
    const { offers: _before, ...rest } = task;
    put({ ...rest, ...(offers.length > 0 ? { offers } : {}) });
  };

  /** The crewmate's changes that are in no commit, in words. */
  const uncommittedWords = (count: number): string => `${count === 1 ? "1 file in your worktree has" : `${count} files in your worktree have`} changes that are not committed`;

  const behind: MergeCards["behind"] = async (task, { head }) => {
    const at = branchOf(workspace, task);
    const current = at && (await git.version(at.repo, at.branch));
    if (!at || current === undefined) return { why: "gone" };
    if (current !== head) return { why: "committed", current };
    return (await git.uncommitted(at.worktree)) > 0 ? { why: "uncommitted", current } : undefined;
  };

  /** Writes the open card's next version; `make` gives undefined when there is nothing to change. */
  const revise = (task: TaskRecord, cardId: string, make: typeof withMergeBack): boolean => {
    const place: CardPlace = { owner: ownerOfProject(task.projectId), cardId };
    const read = store.files.read(place);
    if (read.status !== "ok" || read.saved.state !== "open") return false;
    const card = make(read.saved.card);
    if (!card) return false;
    const put = store.files.put({ ...read.saved, revision: read.saved.revision + 1, revisedAt: now(), card });
    if (!put.ok) {
      say(`the merge of ${cardId} could not be held or given back: ${put.message}`);
      return false;
    }
    store.index.follow(cardPaths(place).card);
    changed({ cards: [{ cardId, owner: place.owner }] });
    return true;
  };

  const hold: MergeCards["hold"] = (folder, cardId, held) => {
    const task = taskIn(folder);
    const offer = task?.offers?.find((each) => each.cardId === cardId);
    if (!task || !offer || (offer.held?.why === held.why && offer.held.current === held.current)) return;
    // Told first: a stop in between tells it twice, and never leaves a held card nobody knows of.
    messages.deliver(folder, behindText(task, offer, held));
    if (offer.held?.why !== held.why) revise(task, cardId, (card) => withMergeHeld(card, held.why));
    putOffers(task, (task.offers ?? []).map((each) => (each.cardId === cardId ? { ...each, held } : each)));
  };

  const release = (folder: string, cardId: string): void => {
    const task = taskIn(folder);
    if (!task || !revise(task, cardId, withMergeBack)) return;
    putOffers(
      task,
      (task.offers ?? []).map((each) => {
        const { held: _over, ...rest } = each;
        return each.cardId === cardId ? rest : each;
      }),
    );
  };

  const shapeRefusal: MergeCards["shapeRefusal"] = ({ intent, inFolder }) => {
    if (inFolder) return folderTexts.nothingToMerge;
    const deliverable = deliverableFor(intent, undefined);
    if (deliverable === "change") return undefined;
    return withAppToolWords("commands", () => (deliverable === "answer" ? EMIT.answerHasNoMerge() : EMIT.operationHasNoMerge()));
  };

  /** Why a task that waits on others cannot merge and close, in Infinitary's words. */
  const waitsRefusal = (task: TaskRecord, waits: readonly TaskRecord[]): string => {
    const one = waits.length === 1;
    return withAppToolWords("commands", () =>
      EMIT.mergeWaitsOnOpenWork({
        waiting: { text: GRAPH.closeWaits({ task, names: waits.map(({ key, title }) => `${key} "${title}"`).join(", "), one, holding: waits, them: one ? "it" : "them", blockers: waits }) },
      }),
    );
  };

  const keep: MergeCards["keep"] = (folder, cardId, offer) => {
    const task = taskIn(folder);
    if (!task || (!offer && !task.offers?.some((each) => each.cardId === cardId))) return;
    putOffers(task, [...(task.offers ?? []).filter((each) => each.cardId !== cardId), ...(offer ? [{ cardId, ...offer }] : [])]);
  };

  /** The tasks of which a card is being made ready. */
  const offering = new Set<string>();

  const readyOffer: MergeCards["offer"] = async (task, { title, after, squash }) => {
    const shape = shapeRefusal(task);
    if (shape !== undefined) return { ok: false, refusal: shape };
    const waits = after === "close" ? openWaits(files, index, task) : [];
    if (waits.length > 0) return { ok: false, refusal: waitsRefusal(task, waits) };
    if (isLanding(taskFolderOf(task))) return refused("the captain has pressed a card of this task, and Crew is carrying that out. End your turn: it goes on when you have none.");
    if (squash && squash.subject.trim() === "") return refused("squash has a blank subject.");
    const at = branchOf(workspace, task);
    const head = at && (await git.version(at.repo, at.branch));
    if (!at || head === undefined) return refused(`the branch ${task.branch ?? "of this task"} is not in the project's repository, so there is nothing to merge.`);
    const uncommitted = await git.uncommitted(at.worktree);
    if (uncommitted > 0) return refused(`${uncommittedWords(uncommitted)}, and a merge would leave them out. Commit what belongs to the work, take the rest back, and show the card again.`);
    if ((await git.ahead(at.repo, at.branch)) === 0) return refused(`the branch ${at.branch} has no commit that main does not have, so there is nothing to merge.`);
    const looked = await beforeMergeCard({ ...at, task, head });
    if (!looked.ok) return refused(looked.reason);
    // What is shown is what is there now: Crew's own commit on top at most.
    const added = looked.head === head || (await git.parents(at.repo, looked.head)).join() === head;
    if (!added || (await git.version(at.repo, at.branch)) !== looked.head) return refused(`the branch ${at.branch} moved from ${short(head)} while Crew looked at it. Show the card again.`);
    const message = async (besides?: string): Promise<{ subject: string; body: string }> =>
      squash ? { subject: squash.subject.trim(), body: squash.body?.trim() ?? "" } : messageOf(title, (await git.messages(at.repo, at.branch, besides)).filter((each) => !isCrewCommit(each)));
    const { lookedAt, leftOut } = looked;
    const offerWith = (words: { subject: string; body: string }): Offered["offer"] => ({
      head: looked.head,
      after,
      ...words,
      ...(lookedAt !== undefined ? { lookedAt } : {}),
      ...(leftOut && leftOut.length > 0 ? { leftOut } : {}),
    });
    if (task.delivery === "local-only") return { ok: true, offer: offerWith(await message()) };
    if (!pullRequests) return refused(`Crew cannot deliver work as ${task.delivery}.`);
    const published = await pullRequests.publish({ ...at, task: taskIn(taskFolderOf(task)) ?? task, head: looked.head, message });
    if (!published.ok) return refused(published.reason);
    const { pullRequest, pushed, maintainer } = published;
    // Before the card: a Discard has to find it whatever becomes of the card.
    const current = taskIn(taskFolderOf(task));
    if (current) put({ ...current, pullRequest });
    return { ok: true, offer: { ...offerWith(published.message), pushed }, pullRequest, ...(maintainer !== undefined ? { maintainer } : {}) };
  };

  return {
    shapeRefusal,
    behind,
    hold,
    isOffering: (folder) => offering.has(folder),
    async offer(task, asked) {
      const folder = taskFolderOf(task);
      if (offering.has(folder)) return refused("Crew is still making a card of this task ready. Wait for the answer of that call.");
      offering.add(folder);
      try {
        return await readyOffer(task, asked);
      } finally {
        offering.delete(folder);
      }
    },
    keep,
    async follow(folder) {
      const task = taskIn(folder);
      if (task?.status !== "active" || isLanding(folder)) return;
      for (const offer of task.offers ?? []) {
        // A card that asks no more, declined or taken back, offers nothing.
        const card = store.files.read({ owner: ownerOfProject(task.projectId), cardId: offer.cardId });
        if (card.status === "missing" || (card.status === "ok" && card.saved.state !== "open")) {
          keep(folder, offer.cardId, undefined);
          continue;
        }
        const found = await behind(task, offer);
        // The card may have been shown again, or pressed, while git answered.
        const current = taskIn(folder)?.offers?.find(({ cardId }) => cardId === offer.cardId);
        if (isLanding(folder) || current?.head !== offer.head) continue;
        if (found) hold(folder, offer.cardId, found);
        else if (current.held) release(folder, offer.cardId);
      }
    },
  };
}

/** What a card's Merge leaves of the task; undefined for a card that has none. */
export const mergeAfter = (actions: readonly { effect?: unknown }[]): MergeOffer["after"] | undefined =>
  actions.flatMap((action) => mergeEffectOf(action as Parameters<typeof mergeEffectOf>[0]) ?? []).map(({ after }) => (after === "continue" ? "continue" : "close"))[0];
