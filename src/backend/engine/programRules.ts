// How many parts a crewmate's programs may have before the Owner is asked. `programsWithoutAsking` in the workspace's
// `Apps/pomade-crew/settings.json` lifts the question; it is off when the file says nothing, and only the limits of
// crewmates at work and of a task's cost hold a program then. Read at every start, so a change holds from the next one.

import type { EngineProgramRules } from "../../engine/contract.ts";
import { APP_SETTINGS, readAppSettings } from "./sessions.ts";

/** Enough for one crewmate per page of a set of docs, or per area of a project. */
const FREE_PARTS = 8;

/** What the file can't be made sense of with keeps the question, and is said once. */
export function programRules(workspace: string, say: (words: string) => void): EngineProgramRules {
  let said = "";
  return {
    freeParts() {
      const read = readAppSettings(workspace);
      const value = "raw" in read ? (read.raw["programsWithoutAsking"] ?? false) : undefined;
      const isAnswer = typeof value === "boolean";
      const problem = isAnswer ? "" : `${APP_SETTINGS}: ${"problem" in read ? read.problem : `"programsWithoutAsking" is ${JSON.stringify(value)}, not true or false`}; programs of more than ${FREE_PARTS} parts ask first`;
      if (problem !== said && problem !== "") say(problem);
      said = problem;
      return value === true ? Infinity : FREE_PARTS;
    },
  };
}
