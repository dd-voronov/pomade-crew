// The text an agent reads out of the parts Crew gives it in.

import type { EngineGiven } from "./contract.ts";

export const givenText = <Given extends EngineGiven | undefined>(given: Given): string | Extract<Given, undefined> =>
  (typeof given === "string" || given === undefined ? given : given.map(({ text }) => text).join("")) as string | Extract<Given, undefined>;
