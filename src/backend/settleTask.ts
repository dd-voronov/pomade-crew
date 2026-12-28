// Closes a task on an agent's word, `settle_task`: as done, or discarded. The checks and their order are
// Infinitary's (upstream `src/core/orchestrator/doneClose.ts` and `taskDrop.ts`), and so are the words, but for the
// few on what Crew does otherwise. A merge is never carried out here: it is the Owner's press on the merge card, or a
// Group Leader's under a standing direction the Owner approved (`directionMerges.ts`).
//
// The record is written last. A stop on the way leaves the task at work, with its crewmate ended or its branch
// gone; the same call again goes on from there.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import { PORTED_WORDS as DONE } from "../process/ported/core/orchestrator/doneClose.ts";
import { PORTED_WORDS as INTAKE } from "../process/ported/core/orchestrator/intake.ts";
import { deliverableFor } from "../process/ported/core/orchestrator/intentBrief.ts";
import { PORTED_WORDS as MERGE } from "../process/ported/core/orchestrator/settleRefusals.ts";
import { discardedText, unlandedWorkText } from "../process/ported/core/orchestrator/settleWords.ts";
import { PORTED_WORDS as DROP } from "../process/ported/core/orchestrator/taskDrop.ts";
import { closingSentenceMissing } from "../process/ported/core/pi/crewTools.ts";
import { PORTED_WORDS as GRAPH } from "../process/ported/core/tasks/taskGraph.ts";
import { STAYS_WORDS } from "../tasks/deliveryWords.ts";
import type { DoneWhy, SettleParams } from "../tasks/groupLeaderCall.ts";
import { folderTexts } from "../tasks/folderTexts.ts";
import { settledText } from "../tasks/landingTexts.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { AfterClose } from "./closeTask.ts";
import type { EndCrewmate } from "./endCrewmate.ts";
import { handleOf, saidOf } from "./filedTasks.ts";
import type { Git } from "./git.ts";
import type { KeptTexts } from "./keptTexts.ts";
import { type BranchPlace, branchOf, type MergeCards } from "./mergeCards.ts";
import type { PullRequests } from "./pullRequests.ts";
import { refuse, type TaskEdits } from "./taskEdits.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import type { TaskLandings } from "./taskLandings.ts";
import { openWaits, waitersOf } from "./taskWaits.ts";

/** An open card of the task's crewmate, by its title. */
export type AskingCard = { title: string; decides: boolean; merges: boolean };

export type SettleTaskOptions = {
  files: TaskFiles;
  index: TaskIndex;
  edits: TaskEdits;
  workspace: string;
  git: Git;
  pullRequests?: PullRequests;
  mergeCards: Pick<MergeCards, "isOffering">;
  isLanding: TaskLandings["isLanding"];
  openCards: (task: TaskRecord) => AskingCard[];
  end: EndCrewmate;
  messages: Pick<KeptTexts, "of">;
  news: Pick<KeptTexts, "deliver">;
  afterClose: AfterClose;
  now: () => number;
};

export type SettleTask = {
  settle(caller: Caller, params: SettleParams, projectId: string, tabs: readonly AgentTabInfo[]): Promise<string>;
  /** Closes a task nobody has started, as `update_task` drop does. */
  drop(caller: Caller, task: TaskRecord, reason: string, carrier: TaskRecord | undefined): string;
  isSettling(folder: string): boolean;
};

/** What is in the task's branch and nowhere else; undefined when it has no branch any more. */
type Work = { at: BranchPlace; tip: string; dirty: number; commits: number };

/** What the close can read of where the work went. */
type Facts = { texts: string[]; merged: string | undefined };

/** What a close leaves on the task's history. */
type Said = { why?: string; sentence?: string; captainWords?: string; facts?: string[]; branch?: string };

/** Whether the crewmate is in a turn, or waits for the Owner in the middle of one. */
export const isWorking = ({ crewmate }: TaskRecord, tabs: readonly AgentTabInfo[]): boolean => {
  const state = crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, tabs)?.state;
  return state === "working" || state === "needs-you";
};

const given = (words: string | undefined): string | undefined => words?.trim() || undefined;

export function settleTask(options: SettleTaskOptions): SettleTask {
  const { files, index, edits, workspace, git, pullRequests, mergeCards, isLanding, openCards, end, messages, news, afterClose, now } = options;
  const settling = new Set<string>();

  const workOf = async (task: TaskRecord): Promise<Work | undefined> => {
    const at = branchOf(workspace, task);
    const tip = at && (await git.version(at.repo, at.branch));
    return at && tip !== undefined ? { at, tip, dirty: await git.uncommitted(at.worktree), commits: await git.ahead(at.repo, at.branch) } : undefined;
  };

  /** Writes the closed record and does what follows from it. */
  const close = (caller: Caller, task: TaskRecord, outcome: "done" | "dropped", said: Said, carrier?: TaskRecord): void => {
    // First, so the waits on this task move to the one that does its work before the close ends them.
    if (carrier) edits.link(edits.current(task), carrier, "replaced-by");
    const at = now();
    const { offers: _offers, leftOut: _leftOut, startPolicy: _policy, ...rest } = edits.current(task);
    edits.put({ ...rest, status: outcome, closedAt: at });
    files.addEvent(taskFolderOf(task), { at, by: caller.tabId, kind: "settled", outcome, ...said });
    afterClose(task, outcome, `settled@${at}`);
  };

  const endCrewmate = async (task: TaskRecord, refusal: (why: string) => string): Promise<void> => {
    if (task.status !== "active") return;
    const ended = await end(task);
    if (!ended.ended) refuse(refusal(`its crewmate was not ended. ${STAYS_WORDS[ended.why](ended.tabTitle, task.key)} Then settle the task again.`));
  };

  /** A merge with no direction named is never the Group Leader's. */
  const refuseMerge = (task: TaskRecord, mode: "merge-pr" | "land"): never => {
    if (task.status === "open") return refuse(`Nothing was merged. ${handleOf(task)} has not started, so there is nothing to merge.`);
    if (task.status !== "active") return refuse(INTAKE.alreadyClosed({ handle: handleOf(task), record: saidOf(task) }));
    const card = openCards(task).find(({ merges }) => merges);
    const why = MERGE.mergeWhy({ hold: undefined, record: {}, asks: undefined, standing: MERGE.mergeStanding({ repo: { name: "Crew" } }) });
    const pointer = MERGE.mergePointer({ open: card && { cardTitle: card.title, label: "Merge" } });
    return refuse(`${MERGE.mergeVerb({ mode })} ${handleOf(task)} is not yours to do: ${why}. ${pointer} Where a standing direction the captain approved lets this work merge without asking, name it with --direction d:<id>.`);
  };

  const discard = async (caller: Caller, task: TaskRecord, { confirm, closing_sentence }: SettleParams, tabs: readonly AgentTabInfo[]): Promise<string> => {
    const { key: taskId } = task;
    if (task.status !== "open" && task.status !== "active") refuse(DROP.dropClosed({ taskId, record: saidOf(task) }));
    const sentence = given(closing_sentence);
    const said: Said = sentence !== undefined ? { sentence } : {};
    if (task.status === "open") {
      close(caller, task, "dropped", said);
      return discardedText();
    }
    if (isWorking(task, tabs)) refuse(DROP.dropWorking({ taskId, record: saidOf(task) }));
    const work = await workOf(task);
    if (work && (work.dirty > 0 || work.commits > 0) && !confirm) refuse(unlandedWorkText(task, { dirty: work.dirty > 0, unlandedCommits: work.commits }, undefined));
    const no = (why: string): never => refuse(`Cannot discard ${handleOf(task)}: ${why}`);
    if (work && work.dirty > 0) no(`${work.dirty === 1 ? "1 file in its worktree has" : `${work.dirty} files in its worktree have`} changes that are not committed, and Crew deletes none of those. Have its crewmate commit them or take them back first.`);
    const pulls = task.delivery === "direct-pr" ? pullRequests : undefined;
    const may = work ? await pulls?.mayDrop({ ...work.at, task }) : undefined;
    if (may && !may.ok) no(may.reason);
    await endCrewmate(task, (why) => `Cannot discard ${handleOf(task)}: ${why}`);
    if (work) {
      const dropped = await git.discard(work.at.repo, work.at.branch, work.tip);
      if (!dropped.ok) no(`its crewmate is ended, and its branch stays. ${dropped.reason}`);
    }
    const at = branchOf(workspace, task);
    const left = at && (await pulls?.drop(at));
    if (left && !left.ok) no(`its crewmate is ended and its branch is gone, and its pull request is still open. ${left.reason} Settle the task again to close it.`);
    const number = task.pullRequest?.number;
    const open = left?.ok === true && left.open === true;
    // What a crewmate did in the project's folder itself is there, and Crew touches none of it.
    const filesStay = task.inFolder ? { facts: [folderTexts.filesStay] } : {};
    close(caller, task, "dropped", { ...said, ...filesStay, ...(work ? { facts: [`Its branch ${work.at.branch} was at ${work.tip.slice(0, 7)}`] } : {}) });
    // The agent that started the crewmate hears of a drop another one asked for.
    if (task.startedBy && task.startedBy.tabId !== caller.tabId) {
      news.deliver(taskFolderOf(task), settledText(task, { chose: "discard", ...(number !== undefined ? { pullRequest: { number, open } } : {}), ...(task.inFolder ? { stays: folderTexts.filesStay } : {}) }), "settled");
    }
    if (task.inFolder) return discardedText(folderTexts.filesStay);
    return discardedText(number === undefined ? "" : `Pull request #${number} is ${open ? "still open on GitHub: Crew could not close it" : "closed"}.`);
  };

  /** Why the record holds a close the captain did not ask for; the whole sentence. */
  const heldOnRecord = (task: TaskRecord, why: DoneWhy, carrier: TaskRecord | undefined, tabs: readonly AgentTabInfo[]): string | undefined => {
    const no = (reason: string): string => DONE.refused({ handle: handleOf(task), why: reason });
    const cards = openCards(task);
    const asking = cards.find(({ decides }) => decides);
    if (asking) return no(DONE.cardAsks({ asking }));
    const [note] = cards;
    if (note && deliverableFor(task.intent, undefined) === "answer") return no(`its answer "${note.title}" is still up for the captain to read.`);
    const waits = openWaits(files, index, task).filter(({ id }) => id !== carrier?.id);
    if (waits.length > 0) {
      const one = waits.length === 1;
      return GRAPH.closeWaits({ task, names: waits.map(handleOf).join(", "), one, holding: waits, them: one ? "it" : "them", blockers: waits });
    }
    if (task.status === "open") return undefined;
    const last = files.history(taskFolderOf(task)).filter((event) => event.kind === "report").at(-1);
    if (isWorking(task, tabs) || last?.declared.checkBack) return no(DONE.stillWorking());
    if (why !== "carried_on" && messages.of(taskFolderOf(task))?.status === "waiting") return no("guidance is still queued for its crewmate; let it finish that first.");
    return last ? undefined : no(DONE.notReported());
  };

  const factsOf = async (task: TaskRecord, commit: string | undefined): Promise<Facts> => {
    const texts: string[] = [];
    let merged: string | undefined;
    if (commit !== undefined && task.repoDir !== undefined) {
      const on = await git.isOnMain(`${workspace}/${task.repoDir}`, commit);
      const short = commit.slice(0, 12);
      if (on) merged = short;
      texts.push(on === undefined ? DONE.commitMissing({ short }) : DONE.commitRead({ on, short }));
    }
    return { texts, merged };
  };

  /** Why the Group Leader's own word does not show that the work is delivered. */
  const unproven = (task: TaskRecord, why: DoneWhy, facts: Facts, work: Work | undefined): string | undefined => {
    if (why === "merged" && facts.merged === undefined) return DONE.notMerged();
    if (task.pullRequest && why !== "carried_on") return DONE.ownOpen({ upstream: false, name: `#${task.pullRequest.number}`, carried: DONE.ownOpenCarried() });
    const elsewhere = facts.merged !== undefined || why === "released" || why === "carried_on";
    if (task.status === "open") return elsewhere ? undefined : DONE.notStarted();
    // An answer's working copy went to the task that waits on it.
    const builtOn = why === "answered" && deliverableFor(task.intent, undefined) === "answer" && waitersOf(files, index, task).length > 0;
    return work && (work.dirty > 0 || work.commits > 0) && !elsewhere && !builtOn ? DONE.workNotMerged() : undefined;
  };

  const done = async (caller: Caller, task: TaskRecord, params: SettleParams, projectId: string, tabs: readonly AgentTabInfo[]): Promise<string> => {
    const handle = handleOf(task);
    const no = (why: string): never => refuse(DONE.refused({ handle, why }));
    if (task.status !== "open" && task.status !== "active") no(DONE.alreadyClosed({ record: saidOf(task) }));
    const { why } = params;
    const words = given(params.captain_words);
    if (!why && !words) no(DONE.needsWhy());
    const carriedBy = given(params.carried_by);
    if (why === "carried_on" && carriedBy === undefined) no(DONE.needsCarrier());
    if (why !== "carried_on" && carriedBy !== undefined) no("carried_by goes with why carried_on.");
    const carrier = carriedBy === undefined ? undefined : edits.named(carriedBy, "carried_by", projectId);
    const carrierRefused = carrier && edits.carrierRefusal(task, carrier);
    if (carrierRefused !== undefined) refuse(carrierRefused);
    const evidence = given(params.evidence);
    if (why === "released" && evidence === undefined) no(DONE.needsRelease());
    if (why === "finished" && evidence === undefined) no(DONE.needsResult());
    const delivered = given(params.delivered_in);
    if (delivered !== undefined && /^#?\d{1,6}$/.test(delivered)) no("Crew does not read a pull request by its number; name the commit on the main branch that holds its work.");
    if (delivered !== undefined && !/^[0-9a-f]{7,64}$/i.test(delivered)) no(DONE.deliveryUnread({ named: delivered }));
    if (why === "merged" && delivered === undefined) no(DONE.needsDelivery());

    const held = words === undefined && why ? heldOnRecord(task, why, carrier, tabs) : undefined;
    if (held !== undefined) refuse(held);
    const work = task.status === "active" ? await workOf(task) : undefined;
    const facts = await factsOf(task, delivered);
    const proof = words === undefined && why ? unproven(task, why, facts, work) : undefined;
    if (proof !== undefined) no(proof);

    await endCrewmate(task, (reason) => DONE.refused({ handle, why: reason }));
    // Work that is not on main is not Crew's to drop: its branch stays.
    const removed = work && work.dirty === 0 && work.commits === 0 && (await git.remove(work.at.repo, work.at.branch)).ok;
    if (task.delivery === "direct-pr") {
      const at = branchOf(workspace, task);
      if (at) await pullRequests?.forget(at);
    }
    const kept = work && !removed ? work.at.branch : undefined;
    const texts = [
      ...facts.texts,
      ...(task.pullRequest ? [`Its own pull request #${task.pullRequest.number} stays open on GitHub: closing it is the captain's`] : []),
      ...(kept !== undefined ? [`Its branch ${kept} stays`] : []),
      ...(evidence !== undefined ? [DONE.evidenceNamed({ why, evidence })] : []),
    ];
    const sentence = given(params.closing_sentence);
    const facted = [...texts, ...(carrier ? [DONE.carriedBy({ carrier })] : [])];
    close(
      caller,
      task,
      "done",
      { why: why ?? "word", ...(sentence !== undefined ? { sentence } : {}), ...(words !== undefined ? { captainWords: words } : {}), ...(facted.length > 0 ? { facts: facted } : {}), ...(kept !== undefined ? { branch: kept } : {}) },
      carrier,
    );
    const line = (shown: readonly string[]): string => shown.map((text) => ` ${text.replace(/\.$/, "")}.`).join("");
    if (carrier) return `${INTAKE.closedCarriedOn({ handle, other: carrier.key, named: "" })}${line(texts)}`;
    if (why === "merged" && facts.merged !== undefined) return DONE.closedMerged({ handle, merged: { text: DONE.mergedIn({ name: `commit ${facts.merged}` }) }, factLine: line(texts.slice(1)) });
    return DONE.closedAs({ handle, close: { reason: why ?? "done" }, words, factLine: line(texts) });
  };

  return {
    isSettling: (folder) => settling.has(folder),
    drop(caller, task, reason, carrier) {
      const handle = handleOf(task);
      const refused = carrier && edits.carrierRefusal(task, carrier);
      if (refused !== undefined) refuse(refused);
      close(caller, task, carrier ? "done" : "dropped", { why: reason }, carrier);
      return carrier ? INTAKE.closedCarriedOn({ handle, other: carrier.key, named: "" }) : INTAKE.dropped({ dropped: [], handle, named: "" });
    },
    async settle(caller, params, projectId, tabs) {
      const task = edits.named(params.task_id, "task_id", projectId);
      const { mode, why } = params;
      if (mode === "merge-pr" || mode === "land") return refuseMerge(task, mode);
      const folder = taskFolderOf(task);
      edits.refuseStarting([task]);
      if (settling.has(folder) || isLanding(folder) || mergeCards.isOffering(folder)) {
        const pending = isLanding(folder) ? "what the captain chose on its card" : settling.has(folder) ? "another settle of it" : "a new version of its merge card";
        return refuse(mode === "discard" ? DROP.dropUnderWay({ taskId: task.key, pending }) : DONE.refused({ handle: handleOf(task), why: settling.has(folder) ? DONE.underWay() : `${pending} is already in progress. Wait for its outcome.` }));
      }
      const mayBeSilent = mode === "done" && (why === "answered" || why === "carried_on");
      if (!mayBeSilent && given(params.closing_sentence) === undefined) refuse(closingSentenceMissing(mode));
      settling.add(folder);
      try {
        return mode === "discard" ? await discard(caller, task, params, tabs) : await done(caller, task, params, projectId, tabs);
      } finally {
        settling.delete(folder);
      }
    },
  };
}
