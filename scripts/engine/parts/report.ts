// What a check on the built engine says of itself: a line for each thing it looked at, with the time, and what failed.

const since = Date.now();
export const say = (words: string): void => console.log(`${((Date.now() - since) / 1000).toFixed(1)} s  ${words}`);
export const failures: string[] = [];
export const expect = (what: string, held: boolean): void => {
  say(`${held ? "ok    " : "FAILED"}  ${what}`);
  if (!held) failures.push(what);
};
