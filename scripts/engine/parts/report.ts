// What a check on the built engine says of itself: a line for each thing it looked at, with the time, and what failed.

import { setTimeout as wait } from "node:timers/promises";

const since = Date.now();
export const say = (words: string): void => console.log(`${((Date.now() - since) / 1000).toFixed(1)} s  ${words}`);
export const failures: string[] = [];
export const expect = (what: string, held: boolean): void => {
  say(`${held ? "ok    " : "FAILED"}  ${what}`);
  if (!held) failures.push(what);
};
/** Looks ten times a second until it holds, `seconds` at most. */
export async function holdsWithin(seconds: number, look: () => Promise<boolean> | boolean): Promise<boolean> {
  const end = Date.now() + seconds * 1000;
  let held = await look();
  while (!held && Date.now() < end) {
    await wait(100);
    held = await look();
  }
  return held;
}
