// The texts Crew types into agents about a crewmate's merge card and what became of its press. The body of each is
// Infinitary's wake; the first lines are Crew's.

import { withAppToolWords } from "../process/ported/core/axi/appToolWords.ts";
import { CARRIED_OUT_WORDS } from "../process/ported/core/prompts/choiceCarried.ts";
import { discardedText } from "../process/ported/core/orchestrator/settleWords.ts";
import { renderWake, type WakeFacts } from "../process/ported/core/orchestrator/wakes.ts";
import { shownId } from "../directions/texts.ts";
import { CARD_COMMAND } from "../cards/cardCall.ts";
import type { HeldWhy } from "../cards/heldMerge.ts";
import { crewmateLine, starterLine } from "./newsTexts.ts";
import type { MergeOffer, TaskRecord } from "./record.ts";

type Named = Pick<TaskRecord, "id" | "key" | "title">;

const wake = (facts: WakeFacts): string => withAppToolWords("commands", () => renderWake({ facts }));

/** How a crewmate shows its card again; Infinitary has a command of its own for it. */
const showAgain = (cardId: string): string => `Show the card again with \`${CARD_COMMAND} emit\` and the id ${cardId}, once its body says what the branch holds now.`;

/** Tells a crewmate that its card lost its Merge, since the branch is not what the card shows. */
export function behindText(task: Named, offer: MergeOffer, held: { why: HeldWhy; current?: string }): string {
  const { cardId, head } = offer;
  if (held.why === "committed") {
    const { current } = held;
    return `${crewmateLine(task.key)} ${showAgain(cardId)}\n\n${wake({ kind: "merge-card-behind", lane: "crewmate", card: cardId, task: { id: task.key, title: task.title }, why: "committed", shown: head, ...(current !== undefined ? { current } : {}) })}`;
  }
  if (held.why === "gone") return `${crewmateLine(task.key)}\n\nYour branch is gone, so your merge card ${cardId} has nothing to merge and lost its Merge button. Say in your report what became of it.`;
  return `${crewmateLine(task.key)}\n\nYour merge card ${cardId} shows ${head.slice(0, 7)}, and your worktree has changes that are not committed. A merge would leave them out, so the card has no Merge button now. Commit what belongs to the work and take the rest back. ${showAgain(cardId)} With nothing new to commit, Merge returns by itself when your turn ends.`;
}

const captainSaid = (words: string | undefined): string => (words ? ` The captain said with it: ${words}` : "");

/** Tells a crewmate that its branch landed and its task goes on. */
export function landedText(task: Named & Pick<TaskRecord, "branch">, { commit, words, isPullRequest }: { commit: string | null; words?: string | undefined; isPullRequest: boolean }): string {
  const text = `Your branch ${task.branch ?? ""} and its worktree are made again from ${isPullRequest ? "GitHub's main branch" : "main"}, in the same folder.${captainSaid(words)}`;
  return `${crewmateLine(task.key)} ${isPullRequest ? "Its pull request is merged on GitHub." : "It landed on main here, and there is no pull request."}\n\n${wake({ kind: "merge-continued", ok: true, change: `branch ${task.branch ?? ""}`, ...(commit !== null ? { head: commit.slice(0, 7) } : {}), text })}`;
}

/** Tells a crewmate that the press on its card could not be carried out. */
export function notLandedText(task: Named & Pick<TaskRecord, "branch">, { cardId, why, drop, words, putBack = [] }: { cardId: string; why: string; drop: boolean; words?: string | undefined; putBack?: string[] }): string {
  const card = `Your card ${cardId} is open again.${captainSaid(words)}`;
  if (drop) return `${crewmateLine(task.key)}\n\nThe captain chose Discard on your card, and Crew did not drop your branch. ${why} ${card} Do not go on with the work: put right what stood in the way, and end your turn.`;
  const back = putBack.length > 0 ? ` On the captain's word Crew has put ${putBack.join(", ")} back on your branch in a commit of its own: leave ${putBack.length === 1 ? "it" : "them"} there.` : "";
  return `${crewmateLine(task.key)}\n\n${wake({ kind: "merge-continued", ok: false, change: `branch ${task.branch ?? ""}`, text: `${why} ${card}${back} Put right what stood in the way on your branch, and show the card again if the branch changed.` })}`;
}

/** Tells the agent that started a crewmate that its work was discarded, or that a press could not be carried out. `stays` is what a discard leaves. */
export function settledText(task: Named, outcome: { chose: "merge" | "discard" | "close"; why?: string; back?: boolean; words?: string | undefined; pullRequest?: { number: number; open: boolean }; stays?: string }): string {
  const { chose, why, back = false, words, pullRequest, stays } = outcome;
  const said = why === undefined ? discardedText(stays ?? (pullRequest && `Pull request #${pullRequest.number} is ${pullRequest.open ? "still open on GitHub: Crew could not close it" : "closed"}.`)) : `${why} Its card is open again${back ? ", and Crew brought the crewmate back with the reason" : ""}.`;
  return `${starterLine(task.key)}\n\n${wake({ kind: "settled", task: { id: task.key, title: task.title }, chose, outcome: `${said}${captainSaid(words)}` })}`;
}

/** What a press left behind: `commit` is null when the work was on main before; `keeps` is a branch with work that is nowhere else. */
export type Closing = { chose: "merge"; commit: string | null; pullRequest?: number } | { chose: "close"; pullRequest?: number; keeps?: string };

function closingWords({ title }: Named, closing: Closing): string {
  const { pullRequest } = closing;
  if (closing.chose === "merge") {
    const { commit } = closing;
    if (pullRequest === undefined && commit === null) return "Nothing was left to merge into main.";
    return `Merged ${pullRequest === undefined ? `"${title}" into main` : `pull request #${pullRequest} on GitHub`}.${commit === null ? "" : ` The commit is ${commit.slice(0, 7)}.`}`;
  }
  return [
    "Closed, and Crew merged nothing.",
    ...(pullRequest === undefined ? [] : [`Pull request #${pullRequest} stays on GitHub, where its maintainer decides.`]),
    ...(closing.keeps === undefined ? [] : [`The branch ${closing.keeps} stays here: it has work that is not on ${pullRequest === undefined ? "main" : "GitHub"}.`]),
  ].join(" ");
}

/** Gives the agent that started a crewmate the words that came with the press which closed its task: nobody else is left to read them. */
export function closedWithWordsText(task: Named, { cardId, closing, words }: { cardId: string; closing: Closing; words: string }): string {
  const { chose } = closing;
  const outcome = `${closingWords(task, closing)} ${CARRIED_OUT_WORDS} The crewmate is ended, so whether the words need anything done is yours to decide.${captainSaid(words)}`;
  return `${starterLine(task.key)} The captain pressed ${chose === "merge" ? "Merge" : "Done"} on the crewmate's card ${cardId}.\n\n${wake({ kind: "settled", task: { id: task.key, title: task.title }, chose, outcome })}`;
}

type Under = { id: string; text: string };
const underWords = ({ id, text }: Under): string => `the standing direction ${shownId(id)}, "${text}"`;

/** Tells a Group Leader that its merge under a direction came about, when its call had ended before. */
export function mergedUnderText(task: Named, { commit, pullRequest, under }: { commit: string | null; pullRequest?: number; under: Under }): string {
  const outcome = `${closingWords(task, { chose: "merge", commit, ...(pullRequest !== undefined ? { pullRequest } : {}) })} You merged it under ${underWords(under)}. ${MERGED_ON_NOTE}`;
  return `${starterLine(task.key)}\n\n${wake({ kind: "settled", task: { id: task.key, title: task.title }, chose: "merge", outcome })}`;
}

/** What a Group Leader does with a merge the Owner was not asked about. */
export const MERGED_ON_NOTE = "Report it on a note: Crew lists there what was merged without asking, and under which direction.";

/** Tells a Group Leader that its merge under a direction could not be carried out, when its call had ended before. */
export function unmergedText(task: Named, { why, back, under }: { why: string; back: boolean; under: Under }): string {
  return `${starterLine(task.key)}\n\n${wake({ kind: "settled", task: { id: task.key, title: task.title }, chose: "merge", outcome: `Nothing was merged under ${underWords(under)}. ${why}${back ? " Crew brought the crewmate back with the reason." : ""}` })}`;
}

/** Tells a crewmate that its Group Leader merged under a direction and that this could not be carried out. */
export const notMergedUnderText = (task: Named, why: string): string =>
  `${crewmateLine(task.key)}\n\nThe first mate merged your work under a standing direction of the captain's, and Crew could not carry it out: nothing was merged. ${why} Put right what stood in the way on your branch, commit it, and report finished again with the risk of the change as it is then.`;

/** Wakes a crewmate whose task waited on one that has closed. */
export const dependencyClosedText = (waiter: Named, { key, title }: Named, closed: "done" | "dropped"): string =>
  `${crewmateLine(waiter.key)}\n\n${wake({ kind: "dependency-closed", dependency: { key, title }, closed, wait: "blocks" })}`;
