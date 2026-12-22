import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { isBinary, piecesOf, similarity, tooFarApart } from "./similarity.ts";

/** Numbers that look random and are the same at every run. */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * below);
  };
}

const WORDS = "quiz answer window card letter river été garden Привет stone lamp winter paper ticket morning".split(" ");

function lines(next: (below: number) => number, count: number, longest: number): string[] {
  return Array.from({ length: count }, () => Array.from({ length: next(longest) }, () => WORDS[next(WORDS.length)]).join(" "));
}

/** Git's own answer, in whole percent: the originals as one folder, the copies as another. */
function gitSays(folder: string): Map<string, number> {
  let out = "";
  try {
    execFileSync("git", ["diff", "--no-index", "--raw", "-z", "-M1%", "-l0", "originals", "copies"], { cwd: folder, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    out = String((error as { stdout: Buffer }).stdout);
  }
  const found = new Map<string, number>();
  for (const [, percent, from] of out.matchAll(/ R(\d+)\0([^\0]+)\0([^\0]+)/g)) found.set(from?.split("/").pop() ?? "", Number(percent));
  return found;
}

describe("the similarity of two texts", () => {
  it("is git's own number, for edited, reordered, long-lined, Windows and unfinished texts", () => {
    const next = numbers(18);
    let compared = 0;
    for (let round = 0; round < 25; round++) {
      const original = lines(next, 5 + next(120), round % 3 === 0 ? 80 : 12);
      const copy = original.flatMap((line) => {
        const what = next(100);
        if (what < round * 3) return what % 3 === 0 ? [] : what % 3 === 1 ? lines(next, 1, 12) : [line, ...lines(next, 1, 12)];
        return [line];
      });
      if (round % 7 === 0) copy.reverse();
      const from = Buffer.from(original.join("\n") + (round % 2 === 0 ? "\n" : ""));
      const to = Buffer.from(copy.join(round % 5 === 0 ? "\r\n" : "\n"));
      const folder = tempFolder();
      mkdirSync(join(folder, "originals"));
      mkdirSync(join(folder, "copies"));
      writeFileSync(join(folder, "originals", "a.txt"), from);
      writeFileSync(join(folder, "copies", "b.txt"), to);
      const mine = similarity(piecesOf(from), piecesOf(to));
      const git = gitSays(folder).get("a.txt");
      expect(Math.floor(mine * 100), `round ${round}`).toBe(git ?? 0);
      if (git !== undefined && git < 100) compared++;
    }
    expect(compared).toBeGreaterThan(15);
  });

  it("is never above what the two sizes allow, so leaving a pair out by size loses nothing", () => {
    const next = numbers(7);
    for (let round = 0; round < 400; round++) {
      const all = lines(next, 1 + next(40), 10);
      const a = Buffer.from(all.join("\n"));
      const b = Buffer.from(all.slice(next(all.length)).join(round % 2 === 0 ? "\n" : "\r\n"));
      const alike = similarity(piecesOf(a), piecesOf(b));
      for (const least of [0.3, 0.5, 0.6, 0.9]) if (alike >= least) expect(tooFarApart(a.length, b.length, least)).toBe(false);
    }
  });
});

it("reads a file with a zero byte near its start as binary, as git does", () => {
  expect(isBinary(Buffer.from("plain text"))).toBe(false);
  expect(isBinary(Buffer.from([137, 80, 78, 71, 0, 1]))).toBe(true);
  expect(isBinary(Buffer.concat([Buffer.alloc(8000, 65), Buffer.from([0])]))).toBe(false);
});
