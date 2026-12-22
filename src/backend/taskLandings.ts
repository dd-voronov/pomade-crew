// What Merge, Discard and Done on a crewmate's card do to its task: the steps of `landings.ts` with git, Pomade's
// tabs and the task's files behind them. Crew carries them out, not the agent: the agent's session is ended, the
// version the card showed goes on main as one commit, the branch and its worktree go, and the task has its
// outcome. What cannot be done leaves main as it was, puts the card up again and brings the crewmate back.

import { relative } from "node:path";

import { type CardPlace, cardPaths, NOTE_DONE_ACTION_ID, type SavedCard, settleEffectOf } from "pomade-kit/cards";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { CardLanding, CardLeftOut, CardsChanged } from "../cards/api.ts";
import { PORTED_WORDS as PRESS } from "../process/ported/core/orchestrator/cardActions.ts";
import type { CardEvent, TaskEvent } from "../tasks/api.ts";
import type { StaysWhy } from "../tasks/deliveryWords.ts";
import { closedWithWordsText, type Closing, dependencyClosedText, landedText, notLandedText, settledText } from "../tasks/landingTexts.ts";
import { type LeftOut, type MergeOffer, TASK_FILE, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { CardStore } from "./emitCard.ts";
import type { EndCrewmate } from "./endCrewmate.ts";
import type { CrewmateTurns } from "./crewmateTurns.ts";
import type { Git, NotDone } from "./git.ts";
import type { KeptTexts } from "./keptTexts.ts";
import { type Hindrance, type Landing, type LandingKind, landings, type LandingWork } from "./landings.ts";
import { type BranchPlace, branchOf, mergeAfter, type MergeCards } from "./mergeCards.ts";
import type { FileVersion } from "./privateCopies/privateCopies.ts";
import type { OwnTask } from "./ownTasks.ts";
import type { PullRequests } from "./pullRequests.ts";
import { CREWMATE_MODE, nameTab } from "./startCrewmate.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { openWaits, taskOfId, waitersOf } from "./taskWaits.ts";

/** What a step of the landing works on. */
export type LandingPlace = BranchPlace & { task: TaskRecord; cardId: string };

/**
 * A step of its own after the press and before the merge, with the crewmate ended. It may add one commit of
 * Crew's on top of `head`, the version the card showed, and names it; the merge then takes exactly that commit. It
 * is asked again after a stop of the backend, so it names a commit it has made before and makes no second one.
 * `offer` is what the card showed; its `leftOut` names the files that were kept out, and `putBack` those of them
 * the Owner lets land.
 */
export type BeforeMerge = (at: LandingPlace & { head: string; offer: MergeOffer | undefined; putBack: LeftOut[] }) => Promise<{ ok: true; added?: string } | Hindrance>;

/** Adds nothing. */
export const nothingAdded: BeforeMerge = () => Promise.resolve({ ok: true });

/**
 * How the work of one version gets on main: one way for each delivery. It may be asked again for a version that
 * is there already, and then answers with its commit.
 */
export type MergeWay = (at: LandingPlace & { version: string; message: string }) => Promise<{ ok: true; commit: string | null } | Hindrance>;

const PASSES: ReadonlySet<NotDone["why"]> = new Set(["agents", "busy"]);

/** What kept `pomade-git` from its work, for the Owner. */
function hindered({ why, reason, files }: NotDone): Hindrance {
  if (why === "agents") return { ok: false, waits: true, reason: "An agent is at work in a folder Git would change. This goes on when it is done." };
  if (why === "busy") return { ok: false, waits: true, reason: "Another Git operation is running in the project." };
  if (why === "conflict") return { ok: false, waits: false, reason: `The branch and main changed the same lines of ${files.join(", ")}.` };
  return { ok: false, waits: PASSES.has(why), reason: reason.replace(/[^.!?]$/, "$&.") };
}

/** One commit on the main branch here, made by `pomade-git`. */
export const mergeHere =
  (git: Pick<Git, "merge">): MergeWay =>
  async ({ repo, branch, message }) => {
    const merged = await git.merge(repo, branch, message);
    return merged.ok ? merged : hindered(merged);
  };

/** Why the crewmate is still there, for the Owner. */
const STAYS: Readonly<Record<StaysWhy, (tabTitle: string) => string>> = {
  working: () => "The crewmate is still working. This goes on when its turn ends.",
  "needs-you": () => "The crewmate waits for you in its terminal. Answer it there first.",
  draft: () => "The input box of the crewmate's terminal holds text you have not sent. Send it or clear it.",
  "not-yours": (title) => `Crew did not open the tab “${title}” the crewmate is in, so it does not close it. Close the tab yourself.`,
  "no-pomade": () => "Crew is not connected to Pomade.",
  "not-ready": () => "Pomade is still opening its tabs.",
  failed: () => "Pomade did not end the crewmate's session. Crew tries again.",
};

export type LandingHost = { agentTabs: Pick<HostClient["agentTabs"], "list" | "resume" | "setTitle"> };

/** A press on a crewmate's card. */
export type CardPress = { place: CardPlace; saved: SavedCard; revision: number; button: string; putBack?: readonly FileVersion[] };

export type TaskLandings = {
  /** What a press sets going on the card's task; undefined for a button that acts on none. */
  kindOf(saved: SavedCard, button: string): { own: OwnTask; kind: LandingKind } | undefined;
  /**
   * Checks the press, notes what it sets going and has the card take it. A `string` says why nothing happens, for
   * the Owner.
   */
  press<Taken extends { ok: boolean }>(what: { own: OwnTask; kind: LandingKind }, press: CardPress, take: () => Taken): Promise<Taken | string>;
  /** What became of the press on a card that acts on its task; null for every other card. */
  of(place: CardPlace, saved: SavedCard): CardLanding | null;
  /** The copies of private files that were kept out of what a merge card lands, and which of them the Owner lets land. */
  leftOut(place: CardPlace, saved: SavedCard): CardLeftOut[];
  /** The number of the open pull request of a card's task, where its work lands through one. */
  pullRequestOf(saved: SavedCard): number | null;
  isLanding(folder: string): boolean;
  tryAll(): void;
  settled(): Promise<void>;
  stop(): void;
};

export type TaskLandingsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  store: Pick<CardStore, "files" | "index">;
  git: Git;
  /** Pomade; undefined while it is away. */
  host: () => LandingHost | undefined;
  mergeCards: Pick<MergeCards, "behind" | "hold" | "follow" | "isOffering">;
  end: EndCrewmate;
  turns: Pick<CrewmateTurns, "forget">;
  /** The texts on their way to crewmates, and to the agents that started them, by the task's folder. */
  messages: Pick<KeptTexts, "deliver" | "drop">;
  news: Pick<KeptTexts, "deliver">;
  /** A task closed, after its record says so. */
  closed: () => void;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  beforeMerge?: BeforeMerge;
  /** For the tasks that are delivered as pull requests; without it they do not land. */
  pullRequests?: PullRequests;
  now?: () => number;
  retryMs?: number;
};

const refuse = (reason: string): Hindrance => ({ ok: false, waits: false, reason });
const wait = (reason: string): Hindrance => ({ ok: false, waits: true, reason });
const short = (commit: string): string => commit.slice(0, 7);
/** Names a press to `KeptTexts`: a step that is done twice tells of it once. */
const pressOf = ({ place, revision }: Landing): string => `${place.cardId}@${revision}`;
const isCardEvent = (event: TaskEvent): event is Extract<TaskEvent, CardEvent> => event.kind === "landed" || event.kind === "discarded" || event.kind === "closed";

export function taskLandings(options: TaskLandingsOptions): TaskLandings {
  const { files, index, state, workspace, store, git, host, mergeCards, end, turns, messages, news, closed, changed, say, beforeMerge = nothingAdded, now = Date.now } = options;
  /** What there is on GitHub for a task: nothing for one that lands here. */
  const onGitHub = ({ delivery }: TaskRecord): PullRequests | undefined => (delivery === "direct-pr" ? options.pullRequests : undefined);

  const taskIn = (folder: string): TaskRecord => {
    const read = files.read(folder);
    if (read.status !== "ok") throw new Error(`the file of the task in ${folder} cannot be read`);
    return read.task;
  };
  const put = (task: TaskRecord): void => {
    files.put(task);
    index.follow(`${taskFolderOf(task)}/${TASK_FILE}`);
  };
  const offerOf = (task: TaskRecord, cardId: string): MergeOffer | undefined => task.offers?.find((each) => each.cardId === cardId);
  const placeOf = (task: TaskRecord, { place }: Landing): LandingPlace => {
    const at = branchOf(workspace, task);
    if (!at) throw new Error(`the task ${task.key} has no branch`);
    return { ...at, task, cardId: place.cardId };
  };
  /** What the Owner said with the press. */
  const wordsOf = ({ place }: Landing): string | undefined => {
    const read = store.files.read(place);
    const last = store.files.thread(place).flatMap((entry) => (entry.kind === "version" && entry.saved.state === "answered" ? [entry.saved.answered] : [])).at(-1);
    return (read.status === "ok" && read.saved.state === "answered" ? read.saved.answered : last)?.words;
  };

  const uncommitted = async ({ worktree, repo, branch }: BranchPlace): Promise<Hindrance | undefined> => {
    if ((await git.version(repo, branch)) === undefined) return undefined;
    const count = await git.uncommitted(worktree);
    return count === 0 ? undefined : refuse(`${count === 1 ? "1 file in the task's worktree has" : `${count} files in the task's worktree have`} changes that are not committed.`);
  };

  /** Whether the branch is at the version the card showed, or at the one commit Crew added on top of it. */
  const isShown = async ({ repo, branch }: BranchPlace, { head, added }: Landing): Promise<Hindrance | undefined> => {
    const version = await git.version(repo, branch);
    if (version === undefined) return refuse(`The branch ${branch} is gone.`);
    if (version !== (added ?? head)) return refuse(`The branch is at ${short(version)}, and the card showed ${short(head ?? "")}.`);
    if (added === undefined || added === head) return undefined;
    const parents = await git.parents(repo, added);
    return parents.length === 1 && parents[0] === head ? undefined : refuse(`The commit ${short(added)} is not one commit on top of ${short(head ?? "")}, which the card showed.`);
  };

  /** Another agent in the worktree, which would lose the folder it works in. */
  const otherAgent = async ({ worktree }: BranchPlace): Promise<Hindrance | undefined> => {
    const tabs = await host()?.agentTabs.list().catch(() => undefined);
    if (!tabs) return wait(STAYS["no-pomade"](""));
    const there = tabs.find(({ cwd, state: at }) => at !== "exited" && cwd !== null && !relative(worktree, cwd).startsWith(".."));
    return there && wait(`An agent is in the task's worktree, in the tab “${there.title}”. Close the tab.`);
  };

  const outcomeOf = (landing: Landing, task: TaskRecord): CardEvent => {
    const { kind, place, revision, head, added, commit, message, kept, open } = landing;
    const pullRequest = task.pullRequest ? { pullRequest: task.pullRequest.number } : {};
    const words = wordsOf(landing);
    const pressed = { at: now(), cardId: place.cardId, revision, ...(words ? { words } : {}) };
    if (kind === "merge") {
      const leftOut = withBack(offerOf(task, place.cardId)?.leftOut, landing.putBack);
      return { ...pressed, kind: "landed", head: added ?? head ?? "", commit: commit ?? null, subject: (message ?? "").split("\n")[0] ?? "", ...pullRequest, ...(leftOut.length > 0 ? { leftOut } : {}) };
    }
    if (kind === "discard") return { ...pressed, kind: "discarded", branch: task.branch ?? "", tip: head ?? null, ...pullRequest, ...(open ? { open } : {}) };
    return { ...pressed, kind: "closed", ...pullRequest, ...(kept && task.branch !== undefined ? { branch: task.branch } : {}) };
  };

  /** Takes back the cards of a closed task that still wait: there is no crewmate to answer to. */
  const retireCards = (task: TaskRecord): void => {
    const owner = ownerOfProject(task.projectId);
    const retired = store.index.list({ owner, state: "open" }).cards.flatMap((row) => {
      const place = { owner, cardId: row.cardId };
      if (row.status !== "ok" || row.taskId !== task.id || !store.files.withdraw(place, "Its task is closed.", now()).ok) return [];
      store.index.follow(cardPaths(place).card);
      return [place];
    });
    if (retired.length > 0) changed({ cards: retired });
  };

  /**
   * What the agent that started the crewmate is told of a press that closed the task. As in Infinitary, a merge or a
   * read answer is nothing it has to act on, so it hears of one only with the Owner's words; of a drop always.
   */
  const startersNews = (landing: Landing, task: TaskRecord): string | undefined => {
    const { kind, place, commit = null, open, kept } = landing;
    const words = wordsOf(landing);
    const number = task.pullRequest?.number;
    if (kind === "discard") return settledText(task, { chose: "discard", words, ...(number !== undefined ? { pullRequest: { number, open: open === true } } : {}) });
    if (!words) return undefined;
    const pullRequest = number !== undefined ? { pullRequest: number } : {};
    const closing: Closing = kind === "merge" ? { chose: "merge", commit, ...pullRequest } : { chose: "close", ...pullRequest, ...(kept && task.branch !== undefined ? { keeps: task.branch } : {}) };
    return closedWithWordsText(task, { cardId: place.cardId, closing, words });
  };
  const tellStarter = (landing: Landing, task: TaskRecord, text: string): void => {
    if (task.startedBy) news.deliver(landing.task, text, pressOf(landing));
  };

  const work: LandingWork = {
    pressed({ place, revision, step }) {
      const read = store.files.read(place);
      return step !== "asked" || (read.status === "ok" && read.saved.state === "answered" && read.saved.revision === revision);
    },
    async end({ task: folder }) {
      const ended = await end(taskIn(folder));
      return ended.ended ? { ok: true } : wait(STAYS[ended.why](ended.tabTitle));
    },
    async prepare(landing) {
      const task = taskIn(landing.task);
      const at = placeOf(task, landing);
      const { kind, head, place } = landing;
      if (kind === "close") return { ok: true };
      const open = await uncommitted(at);
      if (open) return open;
      if (kind === "discard") {
        const tip = await git.version(at.repo, at.branch);
        return { ok: true, ...(tip !== undefined ? { head: tip } : {}) };
      }
      if (head === undefined) return refuse("The card names no version of the branch.");
      const offer = offerOf(task, place.cardId);
      const { leftOut = [] } = offer ?? {};
      const back = chosen(leftOut, landing.putBack);
      // Kept on the task, for a card that is shown again when this landing fails.
      if (leftOut.length > 0) {
        const { putBack: before = [], ...rest } = task;
        const all = [...before.filter((each) => !leftOut.some((file) => isSame(file, each))), ...back.map(({ path, hash }) => ({ path, hash }))];
        put({ ...rest, ...(all.length > 0 ? { putBack: all } : {}), updatedAt: now() });
      }
      const made = await beforeMerge({ ...at, head, offer, putBack: back });
      return made.ok ? { ok: true, head, ...(made.added !== undefined ? { added: made.added } : {}) } : made;
    },
    async merge(landing) {
      const task = taskIn(landing.task);
      const at = placeOf(task, landing);
      const waits = landing.after === "close" ? openWaits(files, index, task) : [];
      if (waits.length > 0) return refuse(waitsWords(task, waits));
      const way = task.delivery === "local-only" ? mergeHere(git) : onGitHub(task)?.merge;
      if (!way) return refuse(`Crew cannot land work that is delivered as ${task.delivery}.`);
      // Right before the merge: whatever moved since the press is not what the Owner chose.
      const stands = (await isShown(at, landing)) ?? (await uncommitted(at));
      if (stands) return stands;
      return way({ ...at, version: landing.added ?? landing.head ?? "", message: landing.message ?? task.title });
    },
    async remove(landing) {
      const { kind, head = "", added = head } = landing;
      const task = taskIn(landing.task);
      const at = placeOf(task, landing);
      const there = await git.version(at.repo, at.branch);
      const pulls = onGitHub(task);
      /** Drops the branch here at the version named, wherever its work is. */
      const drop = async (tip: string): Promise<{ ok: true } | Hindrance> => {
        const other = await otherAgent(at);
        if (other) return other;
        const dropped = await git.discard(at.repo, at.branch, tip);
        return dropped.ok ? { ok: true } : refuse(dropped.reason);
      };
      if (kind === "discard") {
        if (there !== undefined) {
          const may = (await pulls?.mayDrop({ ...at, task })) ?? { ok: true };
          const dropped = may.ok ? await drop(head) : may;
          if (!dropped.ok) return dropped;
        }
        // The branch is gone here: whatever GitHub has in the way of the rest is waited for.
        const left = (await pulls?.drop(at)) ?? { ok: true };
        return left.ok ? left : { ...left, waits: true };
      }
      if (kind === "merge" && pulls) {
        const left = await pulls.leave(at);
        // `pomade-git` removes a branch whose work is on the main branch here, and this work is on GitHub's.
        return left.ok && there !== undefined ? drop(added) : left;
      }
      if (kind === "close" && pulls) {
        const isSent = there !== undefined && (await git.uncommitted(at.worktree)) === 0 && (await pulls.isSent(at));
        const dropped = isSent ? await drop(there) : { ok: true as const };
        if (!dropped.ok) return dropped;
        await pulls.forget(at);
        if (isSent) return { ok: true };
      }
      if (there === undefined) return { ok: true };
      // A task that ends with its answer read may leave work nobody asked to merge: that is not Crew's to drop.
      if (kind === "close" && ((await git.ahead(at.repo, at.branch)) > 0 || (await git.uncommitted(at.worktree)) > 0)) return { ok: true, kept: true };
      const removed = await git.remove(at.repo, at.branch);
      return removed.ok ? { ok: true } : hindered(removed);
    },
    async renew(landing) {
      const task = taskIn(landing.task);
      const at = placeOf(task, landing);
      if ((await git.version(at.repo, at.branch)) === undefined) {
        const made = await git.worktree(at.repo, at.branch);
        if (!made.ok) return refuse(made.reason);
      }
      return (await onGitHub(task)?.renew(at)) ?? { ok: true };
    },
    settle(landing) {
      const { task: folder, kind, after, place, revision } = landing;
      const task = taskIn(folder);
      const goesOn = kind === "merge" && after === "continue";
      const noted = files.history(folder).some((event) => isCardEvent(event) && event.cardId === place.cardId && event.revision === revision);
      if (!noted) files.addEvent(folder, outcomeOf(landing, task));
      // The files that were left out are over with this branch.
      const { offers = [], leftOut: _over, pullRequest, ...rest } = task;
      const left = goesOn ? offers.filter(({ cardId }) => cardId !== place.cardId) : [];
      const outcome = kind === "discard" ? ("dropped" as const) : ("done" as const);
      put({ ...rest, ...(left.length > 0 ? { offers: left } : {}), ...(goesOn ? {} : { ...(pullRequest ? { pullRequest } : {}), status: outcome, closedAt: task.closedAt ?? now() }), updatedAt: now() });
      if (goesOn) return;
      retireCards(task);
      turns.forget(folder);
      messages.drop(folder);
      for (const waiter of waitersOf(files, index, task)) messages.deliver(taskFolderOf(waiter), dependencyClosedText(waiter, task, outcome), pressOf(landing));
      const told = startersNews(landing, task);
      if (told !== undefined) tellStarter(landing, task, told);
      closed();
    },
    raise({ place, revision, why = "" }) {
      const read = store.files.read(place);
      // Raised before the stop, or not the card it was.
      if (read.status !== "ok" || read.saved.state !== "answered" || read.saved.revision !== revision) return;
      const { format, owner, relatedProjects, session, card } = read.saved;
      const raised = store.files.put({ format, owner, relatedProjects, session, revision: revision + 1, revisedAt: now(), card, state: "open" });
      if (!raised.ok) throw new Error(raised.message);
      store.files.addMessage(place, { who: "host", text: `Nothing was changed. ${why}`, at: now() });
      store.index.follow(cardPaths(place).card);
      changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
    },
    async resume(landing) {
      const { task: folder, kind, place, step, commit = null, why = "" } = landing;
      const task = taskIn(folder);
      const pomade = host();
      if (!pomade) return wait(STAYS["no-pomade"](""));
      const { crewmate } = task;
      let gone: string | undefined;
      try {
        const tab = crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, await pomade.agentTabs.list());
        if (!crewmate || (!tab && crewmate.sessionId === undefined)) gone = "Crew does not know the crewmate's session, so it did not bring it back.";
        else if (!tab) {
          const { agentId, sessionId = "" } = crewmate;
          const { tabId } = await pomade.agentTabs.resume({ agentId, sessionId, projectId: task.projectId, ...(task.worktreeDir !== undefined ? { cwd: task.worktreeDir } : {}), mode: CREWMATE_MODE, ...(task.model !== undefined ? { model: task.model } : {}), ...(task.effort !== undefined ? { effort: task.effort } : {}), background: true });
          await nameTab(pomade, tabId, task, say);
        }
      } catch (error) {
        const code = error instanceof HostError ? error.code : undefined;
        if (code === "not-found") gone = "Pomade could not resume the crewmate's session: the session, its agent or its folder is gone.";
        else if (code === "invalid-params") gone = "Full autonomy is off in the profile of the crewmate's agent, so Crew did not bring its session back.";
        else if (code === "capability-denied") gone = "The project does not offer the crewmate's agent any more, so Pomade did not bring its session back.";
        else return wait("Pomade did not open the crewmate's session again. Crew tries again.");
      }
      if (gone !== undefined) say(`${task.key}: ${gone}`);
      const words = wordsOf(landing);
      if (step === "settled") messages.deliver(folder, landedText(task, { commit, words, isPullRequest: onGitHub(task) !== undefined }), pressOf(landing));
      else {
        messages.deliver(folder, notLandedText(task, { cardId: place.cardId, why, drop: kind === "discard", words, ...(landing.added !== undefined ? { putBack: (landing.putBack ?? []).map(({ path }) => path) } : {}) }), pressOf(landing));
        tellStarter(landing, task, settledText(task, { chose: kind, why: gone === undefined ? why : `${why} ${gone}`, back: gone === undefined, words }));
        await mergeCards.follow(folder).catch((error: unknown) => say(`the merge card of ${task.key} was not looked at: ${String(error)}`));
      }
      return { ok: true };
    },
  };

  const operations = landings({ state, work, changed: ({ owner, cardId }) => changed({ cards: [{ cardId, owner }] }), say, now, ...(options.retryMs !== undefined ? { retryMs: options.retryMs } : {}) });

  /** Why the branch the card shows cannot be merged now, for the Owner; the card says so too when it has moved. */
  const mergeRefusal = async ({ folder, task }: OwnTask, offer: MergeOffer | undefined): Promise<string | undefined> => {
    if (!offer) return "Crew does not know which version of the branch this card shows. The crewmate has to show it again.";
    const waits = offer.after === "close" ? openWaits(files, index, task) : [];
    if (waits.length > 0) return waitsWords(task, waits);
    const behind = await mergeCards.behind(task, offer);
    if (!behind) return undefined;
    mergeCards.hold(folder, offer.cardId, behind);
    if (behind.why === "committed") return PRESS.choiceUnavailable({ reason: "merge-behind", behind: { why: "committed", shown: offer.head, ...(behind.current !== undefined ? { current: behind.current } : {}) } });
    return behind.why === "gone" ? "The branch is gone, so nothing was merged." : "The task's worktree has changes that are not committed, so nothing was merged. The card now says so.";
  };

  return {
    kindOf(saved, button) {
      const { card } = saved;
      const action = card.actions.find(({ id }) => id === button);
      const kind = !action
        ? button === NOTE_DONE_ACTION_ID && card.actions.length === 0 && card.noteDone?.closesTask === true
          ? ("close" as const)
          : undefined
        : mergeAfter([action]) !== undefined
          ? ("merge" as const)
          : settleEffectOf(action)
            ? ("discard" as const)
            : undefined;
      const task = kind && card.taskId !== undefined ? taskOfId(files, index, card.taskId) : undefined;
      return kind && task ? { own: { folder: taskFolderOf(task), task }, kind } : undefined;
    },
    async press({ own, kind }, { place, saved, revision, button, putBack = [] }, take) {
      // The card itself refuses a press on a version that is not the one it has now.
      if (saved.state !== "open" || saved.revision !== revision) return take();
      const { folder, task } = own;
      if (operations.of(folder)) return UNDER_WAY;
      if (mergeCards.isOffering(folder)) return OFFERING;
      if (task.status !== "active") return PRESS.choiceUnavailable({ reason: "task-closed", behind: undefined });
      const offer = kind === "merge" ? offerOf(task, place.cardId) : undefined;
      const refusal = kind === "merge" ? await mergeRefusal(own, offer) : undefined;
      if (refusal !== undefined) return refusal;
      if (chosen(offer?.leftOut, putBack).length !== putBack.length) return "The files that are left out are no longer those the card showed. Look at them again.";
      if (mergeCards.isOffering(folder)) return OFFERING;
      const after = mergeAfter(saved.card.actions.filter(({ id }) => id === button)) ?? "close";
      const made = operations.press(
        { task: folder, kind, place, revision, after, ...(offer ? { head: offer.head, message: [offer.subject, offer.body].filter((part) => part !== "").join("\n\n") } : {}), ...(putBack.length > 0 ? { putBack: [...putBack] } : {}) },
        take,
      );
      return made === "under-way" ? UNDER_WAY : made;
    },
    of(place, saved) {
      if (saved.state !== "answered" || saved.card.taskId === undefined) return null;
      const [row] = index.named(saved.card.taskId);
      if (!row) return null;
      const folder = folderOfPath(row.path);
      const under = operations.of(folder);
      if (under?.place.cardId === place.cardId) {
        const read = files.read(folder);
        const about = { kind: under.kind, ...(read.status === "ok" && read.task.pullRequest ? { pullRequest: read.task.pullRequest.number } : {}) };
        return under.waits === null ? { status: "running", ...about } : { status: "waiting", ...about, reason: under.waits };
      }
      const done = files.history(folder).find((event) => isCardEvent(event) && event.cardId === place.cardId && event.revision === saved.revision);
      if (!done || !isCardEvent(done)) return null;
      const { at, pullRequest } = done;
      const about = { at, ...(pullRequest !== undefined ? { pullRequest } : {}) };
      if (done.kind === "landed") return { status: "done", kind: "merge", ...about, commit: done.commit };
      if (done.kind === "discarded") return { status: "done", kind: "discard", ...about, tip: done.tip, ...(done.open ? { open: true } : {}) };
      return { status: "done", kind: "close", ...about, ...(done.branch !== undefined ? { branch: done.branch } : {}) };
    },
    pullRequestOf({ card }) {
      const task = card.taskId === undefined ? undefined : taskOfId(files, index, card.taskId);
      return (task?.status === "active" && task.pullRequest?.number) || null;
    },
    leftOut(place, saved) {
      if (saved.card.taskId === undefined) return [];
      const task = taskOfId(files, index, saved.card.taskId);
      if (!task) return [];
      const folder = taskFolderOf(task);
      const shown = (all: readonly (LeftOut & { back: boolean })[]): CardLeftOut[] => all.map(({ path, hash, original, same, back }) => ({ path, hash, original: inProject(original, task.repoDir), same, back }));
      const { leftOut } = offerOf(task, place.cardId) ?? {};
      if (saved.state === "open") return shown(withBack(leftOut, task.putBack));
      if (saved.state !== "answered") return [];
      const under = operations.of(folder);
      if (under?.kind === "merge" && under.place.cardId === place.cardId) return shown(withBack(leftOut, under.putBack));
      const done = files.history(folder).find((event) => event.kind === "landed" && event.cardId === place.cardId && event.revision === saved.revision);
      return done?.kind === "landed" ? shown(done.leftOut ?? []) : [];
    },
    isLanding: (folder) => operations.of(folder) !== undefined,
    tryAll: operations.tryAll,
    settled: operations.settled,
    stop: operations.stop,
  };
}

const isSame = (a: FileVersion, b: FileVersion): boolean => a.path === b.path && a.hash === b.hash;
/** Those of the files left out that the Owner lets land. */
const chosen = (leftOut: readonly LeftOut[] = [], putBack: readonly FileVersion[] = []): LeftOut[] => leftOut.filter((file) => putBack.some((each) => isSame(file, each)));
const withBack = (leftOut: readonly LeftOut[] = [], putBack: readonly FileVersion[] = []): (LeftOut & { back: boolean })[] => leftOut.map((file) => ({ ...file, back: putBack.some((each) => isSame(file, each)) }));
/** A path of the workspace as the project's people know it: from the project's folder when it is in it. */
const inProject = (path: string, repoDir = ""): string => (repoDir !== "" && path.startsWith(`${repoDir}/`) ? path.slice(repoDir.length + 1) : path);

const UNDER_WAY = "Crew is already carrying out your choice on another card of this task.";

const OFFERING = "The crewmate is putting a new version of a card of this task up. Press again when it is there.";

const waitsWords = ({ key }: TaskRecord, waits: readonly TaskRecord[]): string =>
  `${key} waits on ${waits.map((wait) => `${wait.key} “${wait.title}”`).join(", ")}, which ${waits.length === 1 ? "is" : "are"} not closed, so nothing was merged.`;
