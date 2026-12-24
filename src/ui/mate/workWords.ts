// The words about discarded work that is kept, and about checks that start a browser in a group with a read-only project.

import type { KeptWork } from "../../engine/workApi";
import { shortTime } from "../core/time";

/** `Notes`, `Notes and Recipes`, `Notes, Recipes and Plans`. */
export const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`);

/** What a kept piece of work is called; one of a task that no engine knows any more has the task's id alone. */
export const nameOfKept = ({ key, title, task }: Pick<KeptWork, "key" | "title" | "task">): string => `${key ?? task} · ${title ?? "A task that is gone"}`;

/** `discarded 19 Sep`, `discarded today 14:05`, `discarded yesterday`. */
export function discardedWords(at: number, now: number): string {
  const time = shortTime(at, now);
  if (/^\d\d:/.test(time)) return `discarded today ${time}`;
  return `discarded ${time === "Yesterday" ? "yesterday" : time}`;
}

const TICK = "Its checks start a browser or an app";

/** What stands beside the tick of one project; `readOnly` are the names of the group's read-only ones. */
export const tickWords = (ticked: boolean, readOnly: readonly string[]): string => (ticked ? `${TICK}. ${listed(readOnly)} ${readOnly.length === 1 ? "is" : "are"} looked through after each turn here.` : TICK);

/** The one note under the projects: what a tick takes away, and what stands in for it. */
export function guardWords(readOnly: readonly string[]): string {
  const [names, is, there, inIt] = [listed(readOnly), ...(readOnly.length === 1 ? ["is", "there", "it"] : ["are", "in them", "them"])];
  return `${names} ${is} read-only: Crew keeps every command of this crew from writing ${there}. A browser or an app can’t start under that guard. Where you tick it, commands run without the guard. Crew then looks through ${names} after each turn, and a card tells you if anything in ${inIt} changed.`;
}
