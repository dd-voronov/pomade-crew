// The text an agent reads out of the parts Crew gives it in.

import type { EngineGiven } from "./contract.ts";

export const givenText = <Given extends EngineGiven | undefined>(given: Given): string | Extract<Given, undefined> =>
  (typeof given === "string" || given === undefined ? given : given.map(({ text }) => text).join("")) as string | Extract<Given, undefined>;

/** The files a text is made of. */
export const givenPaths = (given: EngineGiven | undefined): string[] =>
  typeof given === "string" || given === undefined ? [] : given.flatMap(({ from }) => (from.kind === "file" ? [from.path] : []));
