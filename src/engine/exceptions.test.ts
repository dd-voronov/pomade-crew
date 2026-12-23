// Crew's exceptions to the engine's texts: how they go in, and that each one says why.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, expect, it } from "vitest";

type Exception = { topic: string; files: string[]; upstream: string; crew: string; reason: string; times?: number };
const { applyExceptions, readExceptions } = (await import(new URL("../../scripts/engine/exceptions.mjs", import.meta.url).href)) as {
  applyExceptions: (dir: string, exceptions: readonly Exception[]) => void;
  readExceptions: (folder: string) => Exception[];
};

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tree(text: string): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), "crew-exceptions-"));
  made.push(dir);
  mkdirSync(join(dir, "src"));
  const file = join(dir, "src/words.ts");
  writeFileSync(file, text);
  return { dir, file };
}
const one = (upstream: string, crew: string): Exception => ({ topic: "words.json", files: ["src/words.ts"], upstream, crew, reason: "a test" });

it("puts Crew's text in the place of Infinitary's, sign for sign", () => {
  const { dir, file } = tree("Turn it on in Settings. Then go on.");
  applyExceptions(dir, [one(" in Settings", " for $& and $1")]);
  expect(readFileSync(file, "utf8")).toBe("Turn it on for $& and $1. Then go on.");
});

it("puts it in as often as it says, and stops at any other number", () => {
  const { dir, file } = tree("Twice. Twice.");
  expect(() => applyExceptions(dir, [{ ...one("Twice.", "Once."), times: 3 }])).toThrow(/2 times in/);
  applyExceptions(dir, [{ ...one("Twice.", "Once."), times: 2 }]);
  expect(readFileSync(file, "utf8")).toBe("Once. Once.");
});

it("stops at a text that is gone, that stands twice, or whose file is gone, and names each with its reason", () => {
  const { dir } = tree("Twice. Twice.");
  const missing = { ...one("Twice.", ""), files: ["src/gone.ts"] };
  expect(() => applyExceptions(dir, [one("Gone.", ""), one("Twice.", "Once."), missing])).toThrow(/0 times in src\/words\.ts: "Gone\." \(a test\)[^]*2 times in src\/words\.ts[^]*no file src\/gone\.ts/);
});

it("holds a reason and a real change in every exception of Crew's", () => {
  const all = readExceptions(fileURLToPath(new URL("../../engine-exceptions", import.meta.url)));
  expect(all.length).toBeGreaterThan(0);
  for (const { reason, files, upstream, crew } of all) {
    expect(reason, upstream).toMatch(/\.$/);
    expect(files.length, upstream).toBeGreaterThan(0);
    expect(crew, upstream).not.toBe(upstream);
  }
});
