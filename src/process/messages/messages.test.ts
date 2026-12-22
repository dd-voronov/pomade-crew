// The message index renders: every wake kind and every other indexed message, with made-up facts,
// in each way a caller sets the words tools are named in, and none says the source app's name.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { withAppToolWords } from "../ported/core/axi/appToolWords.ts";
import { WAKE_KINDS, renderWake } from "../ported/core/orchestrator/wakes.ts";
import { WAKE_FAMILIES, WAKE_INDEX, WORD_INDEX } from "./index.ts";
import type { MessageFacts } from "./types.ts";

/** The text `renderWake` falls back to when a kind's words throw on its facts. */
const NOT_WORDED = "\u0000not worded";

/** Each way a caller sets the words a text names tools in. */
const MODES: Record<string, <T>(work: () => T) => T> = {
  unset: (work) => work(),
  tools: (work) => withAppToolWords("tools", work),
  commands: (work) => withAppToolWords("commands", work),
};

const SOURCE_NAME = /infinitary/i;

function expectIndexed(entry: MessageFacts): void {
  expect(entry.occasion.trim()).not.toBe("");
  expect(entry.occasion).not.toContain("\n");
  expect([2, 4, 5, 8, 9, "none"]).toContain(entry.step);
}

describe("the wake index", () => {
  it("indexes every wake kind, and no other", () => {
    expect(Object.keys(WAKE_INDEX).sort()).toEqual([...WAKE_KINDS].sort());
  });

  for (const [family, kinds] of Object.entries(WAKE_FAMILIES)) {
    describe(family, () => {
      for (const [kind, entry] of Object.entries(kinds)) {
        it(kind, () => {
          expectIndexed(entry);
          expect(entry.sample.kind).toBe(kind);
          for (const [mode, inMode] of Object.entries(MODES)) {
            const text = inMode(() =>
              renderWake({
                facts: entry.sample,
                text: NOT_WORDED,
                ...(entry.ways ? { ways: entry.ways } : {}),
              }),
            );
            expect(text, mode).not.toContain(NOT_WORDED);
            expect(text.trim(), mode).not.toBe("");
            expect(text, mode).not.toMatch(SOURCE_NAME);
          }
        });
      }
    });
  }
});

const PORTED_ROOT = fileURLToPath(new URL("../ported/", import.meta.url));

/** Every ported module with lifted words, by its path under `src/`, and its lifted texts' names. */
async function liftedWords(): Promise<string[]> {
  const names: string[] = [];
  for (const path of readdirSync(PORTED_ROOT, { recursive: true, encoding: "utf8" })) {
    if (!path.endsWith(".ts") || !readFileSync(join(PORTED_ROOT, path), "utf8").includes("export const PORTED_WORDS")) continue;
    const module = (await import(join(PORTED_ROOT, path))) as { PORTED_WORDS: object };
    for (const name of Object.keys(module.PORTED_WORDS)) names.push(`${path}:PORTED_WORDS.${name}`);
  }
  return names;
}

describe("the word index", () => {
  it("indexes every lifted text of every ported file", async () => {
    const indexed = new Set(WORD_INDEX.map((entry) => `${entry.module}:${entry.name}`));
    const lifted = await liftedWords();
    expect(lifted.length).toBeGreaterThan(0);
    expect(lifted.filter((name) => !indexed.has(name))).toEqual([]);
  });

  it("names each message once", () => {
    const names = WORD_INDEX.map((entry) => `${entry.module}:${entry.name}`);
    expect(new Set(names).size).toBe(names.length);
  });

  for (const entry of WORD_INDEX) {
    it(`${entry.module}: ${entry.name}`, () => {
      expectIndexed(entry);
      for (const [mode, inMode] of Object.entries(MODES)) {
        const rendered = inMode(entry.render);
        const texts = typeof rendered === "string" ? [rendered] : rendered;
        expect(texts.length, mode).toBeGreaterThan(0);
        for (const text of texts) {
          expect(text.trim(), mode).not.toBe("");
          expect(text, mode).not.toMatch(SOURCE_NAME);
        }
      }
    });
  }
});
