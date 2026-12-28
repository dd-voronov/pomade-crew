// What calling a request back leaves as it is, in the Owner's words. The discard answers nothing, so all of it is read from the tasks afterwards.

import type { EngineCalledBackTask } from "../../engine/contract.ts";

const WORDS: Readonly<Record<EngineCalledBackTask["is"], string | undefined>> = {
  over: undefined,
  stops: "could not be stopped",
  before: "was there before this request, so it goes on",
  shared: "is also for another message of yours, so it goes on",
  landed: "has something on the main branch already, so it was left as it is",
  merging: "is being merged, so it was left as it is",
  "in-folder": "works in the project’s own folder, where its changes are already, so it goes on",
  finished: "was finished already",
};

export const leftOf = (tasks: readonly EngineCalledBackTask[]): string[] =>
  tasks.flatMap(({ key, title, is }) => {
    const words = WORDS[is];
    return words === undefined ? [] : [`${key} “${title}” ${words}.`];
  });

/** Those that would be closed. */
export const stopsOf = (tasks: readonly EngineCalledBackTask[]): { id: string; key: string; title: string }[] => tasks.flatMap(({ id, key, title, is }) => (is === "stops" ? [{ id, key, title }] : []));
