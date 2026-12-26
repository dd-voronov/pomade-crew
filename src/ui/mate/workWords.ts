// The words about discarded work that is kept, and about checks that start a browser in a group with a read-only project.

import type { DeleteKeptAnswer, KeptWork, NotDeleted } from "../../engine/workApi";
import { sinceWords } from "../core/time";

/** `Notes`, `Notes and Recipes`, `Notes, Recipes and Plans`. */
export const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`);

/** What a kept piece of work is called; one of a task that no engine knows any more has the task's id alone. */
export const nameOfKept = ({ key, title, task }: Pick<KeptWork, "key" | "title" | "task">): string => `${key ?? task} · ${title ?? "A task that is gone"}`;

/** `discarded 19 Sep`, `discarded today 2:05 PM`, `discarded yesterday`. */
export const discardedWords = (at: number, now: number): string => `discarded ${sinceWords(at, now)}`;

/** What the first press on Delete asks, or on Delete all: `count` are listed, and `more` are kept that are not. */
export const deleteQuestion = (count: number, more: number): string =>
  `This deletes the work of ${count === 1 ? "this task" : more > 0 ? `the ${count} tasks listed here` : `all ${count} tasks`} for good. It cannot be undone. Press ${count === 1 ? "Delete" : "Delete all"} again to do it.`;

const WHY_NOT: Readonly<Record<NotDeleted, (project: string) => string>> = {
  missing: (project) => `this work is not kept in ${project} any more.`,
  changed: (project) => `other work of the task is kept in ${project} by now. Look at the list again.`,
  locked: (project) => `another program holds the git of ${project}. Try again in a moment.`,
  "read-only": (project) => `the crew may only read in ${project}. Open it for work first.`,
  "no-repository": (project) => `the folder of ${project} is gone, or has no git any more.`,
  "no-project": (project) => `${project} is not in the group any more.`,
  failed: (project) => `git refused it in ${project}.`,
};
const asSentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** Why kept work was not deleted, or undefined once all of it is gone. */
export function notDeletedWords(results: DeleteKeptAnswer["results"], nameOf: (projectId: string) => string): string | undefined {
  // Of several, one that somebody else took away is as gone as the others.
  const left = results.filter(({ status }) => status !== "deleted" && (status !== "missing" || results.length === 1));
  const whys = [...new Set(left.flatMap(({ status, projectId }) => (status === "deleted" ? [] : [WHY_NOT[status](nameOf(projectId))])))];
  const [first, ...others] = whys;
  if (first === undefined) return undefined;
  return [`${left.length === results.length ? "Nothing was deleted" : `${left.length} of ${results.length} ${left.length === 1 ? "was" : "were"} not deleted`}: ${first}`, ...others.map(asSentence)].join(" ");
}

const TICK = "Its checks start a browser or an app";

/** What stands beside the tick of one project; `readOnly` are the names of the group's read-only ones. */
export const tickWords = (ticked: boolean, readOnly: readonly string[]): string => (ticked ? `${TICK}. ${listed(readOnly)} ${readOnly.length === 1 ? "is" : "are"} looked through after each turn here.` : TICK);

/** The one note under the projects: what a tick takes away, and what stands in for it. */
export function guardWords(readOnly: readonly string[]): string {
  const [names, is, there, inIt] = [listed(readOnly), ...(readOnly.length === 1 ? ["is", "there", "it"] : ["are", "in them", "them"])];
  return `${names} ${is} read-only: Crew keeps every command of this crew from writing ${there}. A browser or an app can’t start under that guard. Where you tick it, commands run without the guard. Crew then looks through ${names} after each turn, and a card tells you if anything in ${inIt} changed.`;
}
